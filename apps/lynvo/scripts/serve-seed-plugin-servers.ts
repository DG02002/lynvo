import { once } from "node:events"
import { createServer } from "node:http"
import type { IncomingMessage, Server, ServerResponse } from "node:http"
import { buffer } from "node:stream/consumers"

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
      return {
        pluginId: getMatchedPlugin(manifest, url)?.id,
        nodes: [{ kind: "playable", label: "Sample video.mkv", url }],
      }
    },
  })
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
      return new Response("Not found", { status: 404 })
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
