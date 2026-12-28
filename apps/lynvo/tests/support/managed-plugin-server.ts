import type {
  ExtractRequest,
  MediaNode,
} from "@dg02002/lynvo-plugin-server-protocol"
import { WorkerEntrypoint } from "cloudflare:workers"

const plugin = {
  id: "onedrive-index",
  displayName: "OneDrive Index",
  hosts: ["media.example"],
  matchers: [{ hosts: ["media.example"] }],
  status: "active",
  version: "1.0.0",
}

const directMedia = {
  id: "direct-media",
  displayName: "Direct Media",
  hosts: [],
  matchStrategy: "probe",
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
      protocolVersion: "2.0",
      pluginServerId: source.pluginServerId,
      auth: { type: "bearer" },
      usage: { endpoint: "/usage" },
      displayName: "Lynvo Plugins",
      matchers: plugin.matchers,
      features: { basicAuth: true, discovery: true },
      extensions: { lynvo: { plugins: [plugin, directMedia] } },
    }
  }

  findArtwork(requests: ReadonlyArray<{ title: string; year?: number }>) {
    return requests.map(({ title, year }) =>
      title === "Heat" && year === 1995
        ? {
            posterPath: "/heat.jpg",
            identity: { providerId: 949, title, year, mediaKind: "movie" },
          }
        : { failed: true }
    )
  }

  discover() {
    return { matched: false }
  }

  async extract(
    { input }: ExtractRequest,
    _requestId: string,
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
    if (url.pathname === "/silent") {
      await scheduler.wait(300_000)
    }
    if (url.pathname === "/stopped/") {
      await shareFirstPages([node("S01E01", "https://cdn.example/1.mkv")])
      throw new Error("Worker exceeded CPU time limit.")
    }
    if (url.pathname === "/large/") {
      return {
        plugin: source,
        nodes: [
          node("S01E01", "https://cdn.example/1.mkv"),
          node("S01E02", "https://cdn.example/2.mkv"),
        ],
        extensions: { lynvo: { isIncomplete: true } },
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
