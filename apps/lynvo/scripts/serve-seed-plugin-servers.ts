import { once } from "node:events"
import { createServer } from "node:http"
import type { IncomingMessage, Server, ServerResponse } from "node:http"
import { buffer } from "node:stream/consumers"
import { setTimeout as delay } from "node:timers/promises"

import {
  PROTOCOL_VERSION,
  createPluginServerRuntime,
  getMatchedPlugin,
  ProtocolError,
} from "@dg02002/lynvo-plugin-server-protocol"
import type {
  PluginServerManifest,
  PluginServerRuntime,
} from "@dg02002/lynvo-plugin-server-protocol"

import { extractSeedListing, SEED_FILE_REPLIES } from "./seed-listings.ts"
import {
  SEED_PLUGIN_SERVERS,
  seedPluginServerUrl,
} from "./seed-plugin-servers.ts"
import type { SeedPluginServer } from "./seed-plugin-servers.ts"

const nextMidnight = (): string =>
  new Date(new Date().setUTCHours(24, 0, 0, 0)).toISOString()

const createSeedRuntime = ({
  id,
  displayName,
  plugins,
  usage,
}: SeedPluginServer): PluginServerRuntime<undefined> => {
  const hasProxyPlugins = plugins.some(
    ({ proxyCreditUsage }) => proxyCreditUsage
  )
  const manifest: PluginServerManifest = {
    protocolVersion: PROTOCOL_VERSION,
    pluginServerId: id,
    displayName,
    features: { basicAuth: true },
    ...(hasProxyPlugins && { proxyProvider: "scrape-do" }),
    plugins,
  }
  return createPluginServerRuntime({
    manifest,
    auth: { validate: () => true },
    usage: () => ({
      metrics: [
        {
          ...usage,
          id: `${id}.daily`,
          unit: "operations",
          period: "daily",
          resetsAt: nextMidnight(),
        },
      ],
    }),
    extract: ({ target }) => {
      if (target.kind !== "url") {
        throw new ProtocolError("UNSUPPORTED_URL", "Only URLs are supported.")
      }
      const { url } = target
      const nodes = extractSeedListing(url)
      if (nodes === "removed") {
        throw new ProtocolError(
          "SOURCE_NOT_FOUND",
          "The Source removed this file."
        )
      }
      return {
        pluginId: getMatchedPlugin(manifest, url)?.id,
        nodes: nodes ?? [{ kind: "playable", label: "Sample video.mkv", url }],
      }
    },
  })
}

const SLOW_REPLY_MS = 20_000

const refuse = (status: number, message: string): Response =>
  Response.json({ error: { message } }, { status })

const refuseLikeStorage = (status: number, code: string): Response =>
  new Response(`<Error><Code>${code}</Code></Error>`, {
    status,
    headers: { "Content-Type": "application/xml" },
  })

const FILE_REPLIES: Readonly<
  Record<(typeof SEED_FILE_REPLIES)[number], () => Response | Promise<Response>>
> = {
  video: () =>
    new Response("\0", {
      status: 206,
      headers: {
        "Content-Type": "video/x-matroska",
        "Content-Range": "bytes 0-0/1",
      },
    }),
  missing: () => refuse(404, "This file does not exist."),
  quota: () =>
    refuse(403, "The download quota for this file has been exceeded."),
  denied: () => refuse(403, "Forbidden"),
  busy: () => refuse(429, "Too many requests"),
  down: () => refuse(503, "Service unavailable"),
  page: () =>
    new Response("<!doctype html><title>Verify to continue</title>", {
      headers: { "Content-Type": "text/html" },
    }),
  slow: async () => {
    await delay(SLOW_REPLY_MS)
    return refuse(504, "Gateway timeout")
  },
  rejected: () => refuseLikeStorage(401, "Unauthorized"),
  expired: () => refuseLikeStorage(403, "ExpiredRequest"),
  bandwidth: () => refuse(509, "Bandwidth Limit Exceeded"),
  offline: () => refuse(521, "Web server is down"),
  archive: () =>
    new Response("PK", { headers: { "Content-Type": "application/zip" } }),
}

const answerFile = async (pathname: string): Promise<Response | undefined> => {
  const [, directory, replyName] = pathname.split("/")
  const reply = SEED_FILE_REPLIES.find((name) => name === replyName)
  return directory === "files" && reply
    ? await FILE_REPLIES[reply]()
    : undefined
}

const answer = async (
  runtime: PluginServerRuntime<undefined>,
  request: Request
): Promise<Response> => {
  switch (`${request.method} ${new URL(request.url).pathname}`) {
    case "GET /manifest":
      return await runtime.handleManifest(request, undefined)
    case "POST /verify":
      return await runtime.handleVerify(request, undefined)
    case "GET /usage":
      return await runtime.handleUsage(request, undefined)
    case "POST /extract":
      return await runtime.handleExtract(request, undefined)
    default:
      return (
        (await answerFile(new URL(request.url).pathname)) ??
        new Response("Not found", { status: 404 })
      )
  }
}

const toRequest = async (
  incoming: IncomingMessage,
  origin: string
): Promise<Request> => {
  const headers = new Headers()
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (typeof value === "string") {
      headers.set(name, value)
    }
  }
  return new Request(new URL(incoming.url ?? "/", origin), {
    method: incoming.method,
    headers,
    body: incoming.method === "POST" ? await buffer(incoming) : undefined,
  })
}

const serve = async (seedServer: SeedPluginServer): Promise<Server> => {
  const runtime = createSeedRuntime(seedServer)
  const origin = seedPluginServerUrl(seedServer)
  const respond = async (
    incoming: IncomingMessage,
    outgoing: ServerResponse
  ): Promise<void> => {
    const response = await answer(runtime, await toRequest(incoming, origin))
    outgoing.writeHead(response.status, Object.fromEntries(response.headers))
    outgoing.end(await response.text())
  }
  const server = createServer(
    (incoming, outgoing) =>
      void respond(incoming, outgoing).catch(() => outgoing.destroy())
  )
  server.listen(seedServer.port, "localhost")
  await once(server, "listening")
  return server
}

export const serveSeedPluginServers = async (): Promise<() => void> => {
  const servers = await Promise.all(SEED_PLUGIN_SERVERS.map(serve))
  return () => {
    for (const server of servers) {
      server.close()
      server.closeAllConnections()
    }
  }
}
