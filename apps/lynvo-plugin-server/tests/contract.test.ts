import {
  PROTOCOL_ERROR_STATUS,
  extractErrorSchema,
  validatePluginServerManifestContract,
  validateExtractSuccessContract,
  validateUsageContract,
} from "@dg02002/lynvo-plugin-server-protocol"
import { exports } from "cloudflare:workers"
import { afterEach, describe, expect, it, vi } from "vitest"

import { GLOBAL_DAILY_OPERATION_LIMIT } from "../src/constants"
import {
  clearUsageCounters,
  currentUsagePeriodKeys,
  setUsageCounters,
} from "./usage-limiter-test-helpers"

afterEach(() => vi.restoreAllMocks())

const authenticatedHeaders = {
  Authorization: "Bearer test-api-key",
  "Content-Type": "application/json",
}

const fetchRoute = (path: string, init?: RequestInit): Promise<Response> =>
  exports.default.fetch(`https://worker.example${path}`, init)

describe("Lynvo Plugin Server protocol routes", () => {
  it("serves a public valid manifest", async () => {
    const response = await fetchRoute("/manifest")
    const manifest: unknown = await response.json()

    expect(response.status).toBe(200)
    expect(validatePluginServerManifestContract(manifest)).toEqual({
      ok: true,
      issues: [],
    })
  })

  it("requires the configured bearer credential", async () => {
    const denied = await fetchRoute("/verify", {
      method: "POST",
    })
    const wrongCredential = await fetchRoute("/verify", {
      method: "POST",
      headers: { Authorization: "Bearer wrong-api-key" },
    })
    const accepted = await fetchRoute("/verify", {
      method: "POST",
      headers: authenticatedHeaders,
    })

    expect(denied.status).toBe(401)
    expect(wrongCredential.status).toBe(401)
    expect(await denied.json()).toMatchObject({
      error: { code: "AUTH_INVALID" },
    })
    expect(accepted.status).toBe(200)
    expect(await accepted.json()).toEqual({ ok: true })
  })

  it("reports finite enforced usage", async () => {
    const response = await fetchRoute("/usage", {
      headers: authenticatedHeaders,
    })
    const usage: unknown = await response.json()

    expect(response.status).toBe(200)
    expect(validateUsageContract(usage)).toEqual({ ok: true, issues: [] })
  })

  it("discovers index URLs without Lynvo knowing their URL pattern", async () => {
    const response = await fetchRoute("/discover", {
      method: "POST",
      headers: authenticatedHeaders,
      body: JSON.stringify({
        url: "https://unknown.example/0:/Collections/",
      }),
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      matched: true,
      pluginId: "bhadoo-google-drive-index",
      confidence: "pattern",
    })
  })

  it("does not claim unrelated URLs during discovery", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("<html></html>")
    )
    const response = await fetchRoute("/discover", {
      method: "POST",
      headers: authenticatedHeaders,
      body: JSON.stringify({ url: "https://unknown.example/movies/" }),
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ matched: false })
  })

  it("extracts a direct drive-index media node", async () => {
    const response = await fetchRoute("/extract", {
      method: "POST",
      headers: authenticatedHeaders,
      body: JSON.stringify({
        pluginId: "bhadoo-google-drive-index",
        input: {
          kind: "source",
          sourceUrl: "https://drive.example/0:/Collections/example.mkv?a=view",
        },
      }),
    })
    const result: unknown = await response.json()

    expect(response.status).toBe(200)
    expect(validateExtractSuccessContract(result)).toEqual({
      ok: true,
      issues: [],
    })
    expect(result).toMatchObject({
      plugin: { pluginId: "bhadoo-google-drive-index" },
      nodes: [{ kind: "playable", label: "example.mkv" }],
    })
  })

  it("keeps schema-valid non-URL input inside the protocol envelope", async () => {
    const response = await fetchRoute("/extract", {
      method: "POST",
      headers: authenticatedHeaders,
      body: JSON.stringify({
        pluginId: "direct-media",
        input: { kind: "source", sourceUrl: "not-a-url" },
      }),
    })

    // Keep this focused on the protocol envelope; the source-specific error
    // code is not part of the logging regression.
    expect(response.ok).toBe(false)
    expect(response.headers.get("content-type")).toContain("application/json")
    const result: unknown = await response.json()
    expect(extractErrorSchema.decode(result).ok).toBe(true)
  })

  it("returns a distinct protocol error for unsupported opaque targets", async () => {
    const response = await fetchRoute("/extract", {
      method: "POST",
      headers: authenticatedHeaders,
      body: JSON.stringify({
        input: { kind: "node", resourceId: "opaque-resource-id" },
      }),
    })

    expect(response.status).toBe(PROTOCOL_ERROR_STATUS.UNSUPPORTED_TARGET)
    expect(await response.json()).toMatchObject({
      ok: false,
      error: {
        code: "UNSUPPORTED_TARGET",
        message:
          "The managed Plugin Server does not resolve opaque resource IDs.",
      },
    })
  })

  it("returns retry guidance when extraction capacity is exhausted", async () => {
    const periodKeys = currentUsagePeriodKeys()
    const outbound = vi.spyOn(globalThis, "fetch").mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          const signal = init?.signal
          signal?.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          })
        })
    )
    try {
      await setUsageCounters(periodKeys, GLOBAL_DAILY_OPERATION_LIMIT)
      const response = await fetchRoute("/extract", {
        method: "POST",
        headers: authenticatedHeaders,
        body: JSON.stringify({
          pluginId: "direct-media",
          input: {
            kind: "source",
            sourceUrl: "https://media.example/video.mp4",
          },
        }),
      })

      const result: unknown = await response.json()
      expect(response.status).toBe(429)
      expect(response.headers.get("retry-after")).toMatch(/^\d+$/)
      expect(result).toMatchObject({
        ok: false,
        error: {
          code: "RATE_LIMITED",
          retryAfterSeconds: expect.any(Number),
        },
      })
      expect(outbound.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
    } finally {
      outbound.mockRestore()
      await clearUsageCounters(periodKeys)
    }
  })

  it("returns a protocol envelope for unknown routes", async () => {
    const response = await fetchRoute("/unknown")
    expect(response.status).toBe(PROTOCOL_ERROR_STATUS.BAD_REQUEST)
    expect(await response.json()).toMatchObject({
      ok: false,
      error: { code: "BAD_REQUEST" },
    })
  })
})
