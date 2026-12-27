import {
  createPluginServerRuntime,
  createProtocolError,
  getExtractTarget,
  PROTOCOL_ERROR_STATUS,
  ProtocolError,
} from "@dg02002/lynvo-plugin-server-protocol"
import type {
  ExtractRequest,
  MediaNode,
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
import { pluginServerRequestLogging } from "./request-logging"
import type { PluginServerRequestLoggingEnvironment } from "./request-logging"
import {
  LynvoPluginServerUsageLimiter,
  readUsage,
  reserveUsage,
  settleUsage,
} from "./usage-limiter"

const buildManifest = (env: Env) => {
  const isDevelopmentEnvironment = env.ENVIRONMENT === "development"
  const docsSeedProxyFixtureFlag: string | undefined =
    env.DOCS_SEED_PROXY_FIXTURE
  return createLynvoPluginServerManifest(env.PUBLIC_ASSET_ORIGIN, {
    docsSeedProxyFixture:
      isDevelopmentEnvironment && docsSeedProxyFixtureFlag === "true",
    displayName: isDevelopmentEnvironment
      ? env.PLUGIN_SERVER_DISPLAY_NAME
      : undefined,
  })
}

const manifests = new WeakMap<Env, ReturnType<typeof buildManifest>>()
const manifestFor = (env: Env) => {
  const cached = manifests.get(env)
  if (cached) {
    return cached
  }
  const manifest = buildManifest(env)
  manifests.set(env, manifest)
  return manifest
}

const keptArtwork: KeptResults = new Map()

type ShareFirstPages = (nodes: ReadonlyArray<MediaNode>) => Promise<void>

const extract = async (
  { request, target, env }: PluginServerRuntimeExtractOptions<Env>,
  shareFirstPages?: ShareFirstPages
) => {
  enrichEvent({
    inputKind: request.input.kind,
    targetKind: target.kind,
    targetHost:
      target.kind === "url" ? URL.parse(target.url)?.hostname : undefined,
  })
  const controller = new AbortController()
  const pending = reserveUsage()
  const extraction = extractWithLynvoPlugin(request, target, {
    publicAssetOrigin: env.PUBLIC_ASSET_ORIGIN,
    signal: controller.signal,
    onFirstPages:
      shareFirstPages &&
      ((nodes) => {
        shareFirstPages(nodes).catch(() => controller.signal.aborted)
      }),
  }).then(
    (result) => ({ result }),
    (error: unknown) => ({ error })
  )
  const reservation = await pending.catch((error: unknown) => {
    controller.abort()
    throw error
  })
  if (!reservation.reserved || !reservation.reservationId) {
    controller.abort()
    throw new ProtocolError(
      "RATE_LIMITED",
      "The Plugin Server has no remaining capacity for this period.",
      { retryAfterSeconds: reservation.retryAfterSeconds }
    )
  }
  let succeeded = false
  try {
    const outcome = await extraction
    if ("error" in outcome) {
      throw outcome.error
    }
    const { result } = outcome
    succeeded = true
    enrichEvent({
      nodeCount: result.nodes.length,
      pluginId: result.plugin.pluginId,
    })
    return result
  } finally {
    waitUntil(settleUsage(succeeded, reservation.reservationId))
  }
}

const runtime = createPluginServerRuntime<Env>({
  manifest: ({ env }) => manifestFor(env),
  auth: {
    validate: ({ request, env }) =>
      validateBearerCredential(request, env.PLUGIN_SERVER_AUTH_KEY),
  },
  usage: readUsage,
  discover: ({ targetUrl }) => discoverLynvoPlugin(targetUrl),
  extract: (options) => extract(options),
  onExtractResult: ({ result }) => {
    if ("error" in result) {
      enrichEvent({ errorCode: result.error.code })
    }
  },
})

const app = new Hono<PluginServerRequestLoggingEnvironment>()

app.use("*", pluginServerRequestLogging())

app.get("/manifest", (c) => runtime.handleManifest(c.req.raw, c.env))
app.post("/verify", (c) => runtime.handleVerify(c.req.raw, c.env))
app.get("/usage", (c) => runtime.handleUsage(c.req.raw, c.env))
app.post("/discover", (c) => runtime.handleDiscover(c.req.raw, c.env))
app.post("/extract", (c) => runtime.handleExtract(c.req.raw, c.env))
app.notFound(() =>
  Response.json(
    {
      ok: false,
      error: { code: "BAD_REQUEST", message: "Route not found." },
      extensions: {},
    },
    { status: PROTOCOL_ERROR_STATUS.BAD_REQUEST }
  )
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
  extract(request: ExtractRequest, shareFirstPages?: ShareFirstPages) {
    return withWideEvent(
      {
        event: "rpc.call",
        requestId: crypto.randomUUID(),
        service: "lynvo-plugin-server",
        route: "extract",
      },
      0.1,
      async () => {
        try {
          return await extract(
            { request, target: getExtractTarget(request), env: this.env },
            shareFirstPages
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
