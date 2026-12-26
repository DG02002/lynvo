import type {
  ExtractRequest,
  MediaNode,
} from "@dg02002/lynvo-plugin-server-protocol"
import { WorkerEntrypoint } from "cloudflare:workers"

const plugin = {
  id: "direct-media",
  displayName: "Direct Media",
  hosts: ["media.example"],
  matchers: [{ hosts: ["media.example"] }],
  status: "active",
  version: "1.0.0",
}

const source = {
  pluginServerId: "com.example.managed",
  displayName: "Lynvo Plugins",
  pluginId: plugin.id,
  pluginName: plugin.displayName,
}

const node = (id: string, url: string): MediaNode => ({
  kind: "playable",
  id,
  label: `${id}.mkv`,
  url,
})

export default class ManagedPluginServer extends WorkerEntrypoint {
  manifest() {
    return {
      protocolVersion: "1.0",
      pluginServerId: source.pluginServerId,
      auth: { type: "bearer" },
      usage: { endpoint: "/usage" },
      displayName: "Lynvo Plugins",
      matchers: plugin.matchers,
      features: { basicAuth: true, discovery: true },
      extensions: { lynvo: { plugins: [plugin] } },
    }
  }

  discover() {
    return { matched: false }
  }

  async extract(
    { input }: ExtractRequest,
    shareFirstPages: (nodes: ReadonlyArray<MediaNode>) => Promise<void>
  ) {
    const url = new URL(
      ("sourceUrl" in input ? input.sourceUrl : input.nodeUrl) ?? ""
    )
    if (url.pathname.startsWith("/fail/")) {
      return {
        ok: false,
        error: { code: url.pathname.slice(6), message: "The source failed." },
        extensions: {},
      }
    }
    if (url.pathname === "/folder/") {
      await shareFirstPages([node("S01E01", "https://cdn.example/1.mkv")])
      return {
        plugin: source,
        nodes: [
          node("S01E01", "https://cdn.example/1.mkv"),
          node("S01E02", "https://cdn.example/2.mkv"),
        ],
        extensions: {},
      }
    }
    if (
      url.pathname === "/pending" &&
      !("resourceId" in input && input.resourceId)
    ) {
      return {
        plugin: source,
        nodes: [],
        pending: { retryAfterSeconds: 5, resumeNodeId: "step-2" },
        extensions: {},
      }
    }
    return {
      plugin: source,
      nodes: [node("Heat.1995.1080p", "https://cdn.example/heat.mkv")],
      extensions: {},
    }
  }
}

export class ArtworkCache extends WorkerEntrypoint {
  override fetch(request: Request) {
    const { pathname } = new URL(request.url)
    if (pathname === "/tmdb/search/movie") {
      return Response.json({
        results: [
          {
            id: 949,
            title: "Heat",
            release_date: "1995-12-15",
            poster_path: "/heat.jpg",
          },
        ],
      })
    }
    if (pathname === "/tmdb/movie/949") {
      return Response.json({
        id: 949,
        title: "Heat",
        release_date: "1995-12-15",
        poster_path: "/heat.jpg",
        genres: [{ name: "Crime" }],
      })
    }
    return new Response(null, { status: 404 })
  }
}
