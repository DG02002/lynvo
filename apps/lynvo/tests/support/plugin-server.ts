import { PROTOCOL_VERSION } from "@dg02002/lynvo-plugin-server-protocol"

export const SERVER_ORIGIN = "https://plugins.example"

export interface UpstreamCall {
  readonly path: string
  readonly operationId: string | null
  readonly authorization: string | null
  readonly body: {
    readonly input?: Readonly<Record<string, string>>
    readonly pluginId?: string
  }
}

export const playable = (name: string, extra: object = {}) => ({
  kind: "playable",
  id: name,
  label: name,
  url: `https://cdn.example/${name}`,
  ...extra,
})

export const mirror = (name: string) => ({
  kind: "resolvable",
  id: name,
  label: name,
  nodeUrl: `https://mirrors.example/${name}`,
  resolutionKind: "mirrors",
})

export const extracted = (nodes: Array<object>, extra: object = {}) => ({
  plugin: {
    pluginServerId: "com.example.plugins",
    displayName: "Example plugins",
    pluginId: "films",
  },
  nodes,
  ...extra,
})

const manifest = {
  protocolVersion: PROTOCOL_VERSION,
  pluginServerId: "com.example.plugins",
  displayName: "Example plugins",
  auth: { type: "bearer" },
  usage: { endpoint: "/usage" },
  matchers: [{ hosts: ["films.example"] }, { hosts: ["mirrors.example"] }],
  features: { lazyNodes: true },
  extensions: {
    lynvo: {
      plugins: [
        {
          id: "films",
          displayName: "Films",
          hosts: ["films.example", "mirrors.example"],
          status: "active",
          version: "1.0.0",
        },
      ],
    },
  },
}

export const pluginServer = (
  extract: (
    call: UpstreamCall,
    attempt: number
  ) => object | Response | Promise<object | Response>,
  serverOrigin = SERVER_ORIGIN
) => {
  const calls: Array<UpstreamCall> = []
  const answer = async (request: Request): Promise<Response> => {
    const { pathname, origin } = new URL(request.url)
    if (origin !== serverOrigin) {
      return new Response(null, { status: 404 })
    }
    switch (pathname) {
      case "/manifest":
        return Response.json(manifest)
      case "/verify":
        return Response.json({ ok: true })
      case "/usage":
        return Response.json({
          metrics: [
            {
              id: "requests",
              label: "Requests",
              used: 1,
              limit: 10,
              unit: "requests",
              period: "daily",
              resetsAt: "2030-01-01T00:00:00.000Z",
            },
          ],
        })
      default: {
        const call: UpstreamCall = {
          path: pathname,
          operationId: request.headers.get("x-operation-id"),
          authorization: request.headers.get("Authorization"),
          body: await request.json(),
        }
        calls.push(call)
        const result = await extract(call, calls.length)
        return "headers" in result ? result : Response.json(result)
      }
    }
  }
  const fetchUpstream = (input: RequestInfo | URL, init?: RequestInit) =>
    answer(new Request(input, init))
  return { calls, fetchUpstream }
}
