import { PROTOCOL_VERSION } from "./models.js"
import type {
  ExtractProtocolError,
  ExtractSuccessResponse,
  PluginServerManifest,
  UsageResponse,
} from "./models.js"

export const validPluginServerManifestFixture: PluginServerManifest = {
  protocolVersion: PROTOCOL_VERSION,
  pluginServerId: "dev.lynvo.example-plugin-server",
  displayName: "Example Plugin Server",
  plugins: [
    {
      id: "example-media",
      displayName: "Example Media",
      status: "active",
      version: "1.0.0",
      matchers: [{ hosts: ["media.example.com"] }],
    },
  ],
}

export const validUsageResponseFixture: UsageResponse = {
  metrics: [
    {
      id: "example-operations-daily",
      label: "Example operations",
      used: 0,
      limit: 1000,
      unit: "operations",
      period: "daily",
      resetsAt: "2030-01-02T00:00:00.000Z",
      pluginId: "example-media",
    },
  ],
}

export const validExtractSuccessFixture: ExtractSuccessResponse = {
  pluginId: "example-media",
  nodes: [
    {
      kind: "playable",
      label: "Example video",
      url: "https://media.example.com/video.mp4",
    },
  ],
}

export const validExtractPendingFixture: ExtractSuccessResponse = {
  nodes: [],
  pending: { retryAfterSeconds: 30, resumeNodeId: "task-42" },
}

export const validExtractErrorFixture: ExtractProtocolError = {
  ok: false,
  error: { code: "UNSUPPORTED_URL", message: "URL is not supported." },
}
