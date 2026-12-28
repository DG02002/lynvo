import {
  OPERATION_ID_HEADER,
  createPluginServerRuntime,
  createProtocolError,
  getExtractTarget,
  PROTOCOL_ERROR_STATUS,
  ProtocolError,
} from "@dg02002/lynvo-plugin-server-protocol"
import type {
  ExtractRequest,
  MediaNode,
  PluginServerManifest,
  PluginServerRuntimeExtractOptions,
} from "@dg02002/lynvo-plugin-server-protocol"
import {
  enrichEvent,
  withWideEvent,
} from "@dg02002/lynvo-plugin-server-protocol/wide-event"
import { exports, waitUntil, WorkerEntrypoint } from "cloudflare:workers"
import { Hono } from "hono/tiny"

import type { MediaArtworkRequest } from "./artwork/contracts"
import { findArtwork } from "./artwork/find-artwork"
import { createArtworkReader } from "./artwork/reader"
import type { KeptResults } from "./artwork/reader"
import { validateBearerCredential } from "./auth"
import {
  createLynvoPluginServerManifest,
  discoverLynvoPlugin,
  extractWithLynvoPlugin,
} from "./plugin-catalog"
import {
  pluginServerRequestLogging,
  safeCorrelationId,
} from "./request-logging"
import type { PluginServerRequestLoggingEnvironment } from "./request-logging"
import {
  LynvoPluginServerUsageLimiter,
  readUsage,
  reserveUsage,
  settleUsage,
} from "./usage-limiter"

const manifests = new WeakMap<Env, PluginServerManifest>()
const manifestFor = (env: Env) => {
  const cached = manifests.get(env)
  if (cached) {
    return cached
  }
  const manifest = createLynvoPluginServerManifest(env.PUBLIC_ASSET_ORIGIN)
  manifests.set(env, manifest)
  return manifest
}

const keptArtwork: KeptResults = new Map()

type ShareFirstPages = (nodes: ReadonlyArray<MediaNode>) => Promise<void>

const extract = async (
  { request, target }: Omit<PluginServerRuntimeExtractOptions<Env>, "env">,
  shareFirstPages?: ShareFirstPages,
  operationId?: string
) => {
  enrichEvent({
    inputKind: request.input.kind,
    targetKind: target.kind,
    targetHost:
      target.kind === "url" ? URL.parse(target.url)?.hostname : undefined,
  })
  const reservation = await reserveUsage(operationId)
  if (!reservation.reserved || !reservation.reservationId) {
    throw new ProtocolError(
      "RATE_LIMITED",
      reservation.inFlight
        ? "This operation is already in progress."
        : "The Plugin Server has no remaining capacity for this period.",
      { retryAfterSeconds: reservation.retryAfterSeconds }
    )
  }
  let succeeded = false
  try {
    const result = await extractWithLynvoPlugin(request, target, {
      onFirstPages:
        shareFirstPages &&
        ((nodes) => {
          void shareFirstPages(nodes).catch(() => undefined)
        }),
    })
    succeeded = true
    enrichEvent({
      nodeCount: result.nodes.length,
      pluginId: result.pluginId,
    })
    return result
  } finally {
    waitUntil(settleUsage(succeeded, reservation.reservationId))
  }
}

const runtime = createPluginServerRuntime<{
  bindings: Env
  operationId?: string
}>({
  manifest: ({ env }) => manifestFor(env.bindings),
  auth: {
    validate: ({ request, env }) =>
      validateBearerCredential(request, env.bindings.PLUGIN_SERVER_AUTH_KEY),
  },
  usage: readUsage,
  extract: ({ request, target, env }) =>
    extract({ request, target }, undefined, env.operationId),
  onExtractResult: ({ result }) => {
    if ("error" in result) {
      enrichEvent({ errorCode: result.error.code })
    }
  },
})

const app = new Hono<PluginServerRequestLoggingEnvironment>()

app.use("*", pluginServerRequestLogging())

app.get("/manifest", (context) =>
  runtime.handleManifest(context.req.raw, { bindings: context.env })
)
app.post("/verify", (context) =>
  runtime.handleVerify(context.req.raw, { bindings: context.env })
)
app.get("/usage", (context) =>
  runtime.handleUsage(context.req.raw, { bindings: context.env })
)
app.post("/extract", (context) =>
  runtime.handleExtract(context.req.raw, {
    bindings: context.env,
    operationId: safeCorrelationId(context.req.header(OPERATION_ID_HEADER)),
  })
)
app.notFound(() =>
  Response.json(createProtocolError("BAD_REQUEST", "Route not found."), {
    status: PROTOCOL_ERROR_STATUS.BAD_REQUEST,
  })
)

export { ArtworkCache } from "./artwork-cache"
export { LynvoPluginServerUsageLimiter }
export default class ManagedPluginServer extends WorkerEntrypoint<Env> {
  override fetch(request: Request) {
    return app.fetch(request, this.env, this.ctx)
  }
  manifest() {
    return manifestFor(this.env)
  }
  discover(targetUrl: string) {
    return discoverLynvoPlugin(targetUrl)
  }
  findArtwork(requests: ReadonlyArray<MediaArtworkRequest>) {
    const read = createArtworkReader(exports.ArtworkCache, keptArtwork)
    return Promise.all(requests.map((request) => findArtwork(read, request)))
  }
  extract(
    request: ExtractRequest,
    requestId: string,
    shareFirstPages?: ShareFirstPages
  ) {
    return withWideEvent(
      {
        event: "rpc.call",
        requestId,
        service: "lynvo-plugin-server",
        route: "extract",
      },
      { sampleRate: this.env.ENVIRONMENT === "development" ? 1 : 0.1 },
      async () => {
        try {
          return await extract(
            { request, target: getExtractTarget(request) },
            shareFirstPages,
            requestId
          )
        } catch (error) {
          const failure =
            error instanceof ProtocolError
              ? error
              : new ProtocolError(
                  "TEMPORARY_FAILURE",
                  "Source extraction failed."
                )
          enrichEvent({
            ok: false,
            status: PROTOCOL_ERROR_STATUS[failure.code],
            errorCode: failure.code,
          })
          return createProtocolError(
            failure.code,
            failure.message,
            failure.retryAfterSeconds
          )
        }
      }
    )
  }
}
