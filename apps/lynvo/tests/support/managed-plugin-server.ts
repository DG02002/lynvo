import type {
  ExtractRequest,
  MediaNode,
} from "@dg02002/lynvo-plugin-server-protocol"
import type { MediaArtworkRequest } from "@lynvo/lynvo-plugin-server/artwork-contracts"
import { WorkerEntrypoint } from "cloudflare:workers"

const plugin = {
  id: "onedrive-index",
  displayName: "OneDrive Index",
  matchers: [{ hosts: ["media.example"] }],
  status: "active",
  version: "1.0.0",
}

const directMedia = {
  id: "direct-media",
  displayName: "Direct Media",
  matchStrategy: "probe",
  status: "active",
  version: "1.0.0",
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
      pluginServerId: "com.example.managed",
      displayName: "Lynvo Plugins",
      features: { basicAuth: true },
      plugins: [plugin, directMedia],
    }
  }

  findArtwork(requests: ReadonlyArray<MediaArtworkRequest>) {
    return requests.map(({ title, year, episodeNumber, knownShowId }) => {
      if (title === "Heat" && year === 1995) {
        return {
          posterPath: "/heat.jpg",
          identity: { providerId: 949, title, year, mediaKind: "movie" },
        }
      }
      if (title !== "Night Harbor") {
        return { failed: true }
      }
      const show = {
        posterPath: "/harbor.jpg",
        identity: { providerId: 7, title },
      }
      return episodeNumber && knownShowId === 7
        ? {
            ...show,
            episodeTitle: `Tide ${episodeNumber}`,
            stillPath: `/still-${episodeNumber}.jpg`,
          }
        : show
    })
  }

  discover() {
    return undefined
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
        pluginId: plugin.id,
        nodes: [
          node("S01E01", "https://cdn.example/1.mkv"),
          node("S01E02", "https://cdn.example/2.mkv"),
        ],
        isIncomplete: true,
      }
    }
    if (url.pathname === "/folder/") {
      await shareFirstPages([node("S01E01", "https://cdn.example/1.mkv")])
      return {
        pluginId: plugin.id,
        nodes: [
          node("S01E01", "https://cdn.example/1.mkv"),
          node("S01E02", "https://cdn.example/2.mkv"),
        ],
      }
    }
    if (
      url.pathname === "/pending" &&
      !("resourceId" in input && input.resourceId)
    ) {
      return {
        pluginId: plugin.id,
        nodes: [],
        pending: { retryAfterSeconds: 5, resumeNodeId: "step-2" },
      }
    }
    return {
      pluginId: plugin.id,
      nodes: [node("Heat.1995.1080p", "https://cdn.example/heat.mkv")],
    }
  }
}
