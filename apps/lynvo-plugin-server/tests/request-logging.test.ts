import { enrichEvent } from "@dg02002/lynvo-plugin-server-protocol/wide-event"
import { env } from "cloudflare:workers"
import { Hono } from "hono/tiny"
import { afterEach, describe, expect, it, vi } from "vitest"

import { pluginServerRequestLogging } from "../src/request-logging"
import type { PluginServerRequestLoggingEnvironment } from "../src/request-logging"
afterEach(() => vi.restoreAllMocks())
const environment: LynvoPluginServerBindings = {
  ENVIRONMENT: "production",
  SERVICE_VERSION: "0.1.0",
  COMMIT_HASH: "unknown",
  CF_VERSION_METADATA: {
    id: "plugin-version",
    tag: "",
    timestamp: "2026-08-18T00:00:00.000Z",
  },
  PUBLIC_ASSET_ORIGIN: "http://localhost:5173/lynvo-plugin-server-assets",
  PLUGIN_SERVER_AUTH_KEY: "test-api-key",
  LYNVO_PLUGIN_SERVER_USAGE_LIMITER: env.LYNVO_PLUGIN_SERVER_USAGE_LIMITER,
}

describe("Plugin Server request logging", () => {
  it.each([200, 429])(
    "emits one correlated event for status %i",
    async (status) => {
      const log = vi.spyOn(console, "log").mockImplementation(() => {})
      const app = new Hono<PluginServerRequestLoggingEnvironment>()
      app.use("*", pluginServerRequestLogging(status === 200 ? 1 : 0))
      app.post("/extract", () => {
        if (status === 429) {
          enrichEvent({ errorCode: "RATE_LIMITED" })
        }
        return new Response(null, { status })
      })
      const response = await app.request(
        new Request("https://plugin.example/extract", {
          method: "POST",
          headers: {
            "x-request-id": "request-one",
            "x-operation-id": "request-one:source",
          },
        }),
        undefined,
        environment
      )
      expect(response.headers.get("x-request-id")).toBe("request-one")
      expect(log).toHaveBeenCalledOnce()
      const event: unknown = JSON.parse(String(log.mock.calls[0][0]))
      expect(event).toMatchObject({
        requestId: "request-one",
        operationId: "request-one:source",
        operation: "extract",
        status,
        durationMs: expect.any(Number),
        serviceVersion: "0.1.0",
        commitHash: "unknown",
        versionId: "plugin-version",
        outcome: status === 200 ? "success" : "failure",
      })
      if (status === 429) {
        expect(event).toMatchObject({
          retryable: true,
          failureStage: "response",
          errorCode: "RATE_LIMITED",
        })
      }
    }
  )
})
