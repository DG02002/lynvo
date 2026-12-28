import {
  PROTOCOL_ERROR_STATUS,
  parseExtractSuccessContract,
  parseUsageResponseContract,
  validatePluginServerManifestContract,
  validateVerifyErrorContract,
} from "@dg02002/lynvo-plugin-server-protocol"
import { describe, expect, it } from "vitest"

import app, { manifest } from "../src/index.js"

const environment = {
  LYNVO_PLUGIN_SERVER_API_KEY: "local-test-secret",
}

const authorizedHeaders = {
  Authorization: "Bearer local-test-secret",
}

const verify = async (origin: string, ENVIRONMENT: string) => {
  const response = await app.fetch(
    new Request(`${origin}/verify`, { method: "POST" }),
    { ...environment, ENVIRONMENT }
  )
  return response.status
}

describe("__PROJECT_DISPLAY_NAME__ Plugin Server contract", () => {
  it("publishes a valid manifest", () => {
    expect(validatePluginServerManifestContract(manifest)).toEqual({
      ok: true,
      issues: [],
    })
  })

  it("rejects invalid authentication", async () => {
    const response = await app.fetch(
      new Request("https://worker.example/verify", { method: "POST" }),
      environment
    )
    const wrongCredential = await app.fetch(
      new Request("https://worker.example/verify", {
        method: "POST",
        headers: { Authorization: "Bearer wrong-secret" },
      }),
      environment
    )

    expect(response.status).toBe(401)
    expect(wrongCredential.status).toBe(401)
    expect(validateVerifyErrorContract(await response.json())).toEqual({
      ok: true,
      issues: [],
    })
  })

  it("accepts a missing key only from localhost in development", async () => {
    expect(await verify("http://localhost:8787", "development")).toBe(200)
    expect(await verify("http://localhost:8787", "production")).toBe(401)
    expect(await verify("https://worker.example", "development")).toBe(401)
  })

  it("publishes finite usage for an authorized request", async () => {
    const response = await app.fetch(
      new Request("https://worker.example/usage", {
        headers: authorizedHeaders,
      }),
      environment
    )

    expect(response.status).toBe(200)
    expect(
      parseUsageResponseContract(await response.json()).value
    ).toMatchObject({
      metrics: [{ id: "example-operations-daily" }],
    })
  })

  it("returns a valid extraction envelope", async () => {
    const response = await app.fetch(
      new Request("https://worker.example/extract", {
        method: "POST",
        headers: { ...authorizedHeaders, "content-type": "application/json" },
        body: JSON.stringify({
          input: {
            kind: "source",
            sourceUrl: "https://media.example.com/video.mp4",
          },
        }),
      }),
      environment
    )

    const parsedBody = parseExtractSuccessContract(await response.json())
    expect(response.status).toBe(200)
    expect(parsedBody).toMatchObject({
      ok: true,
      issues: [],
    })
    expect(parsedBody.value?.nodes[0]).toMatchObject({
      url: "https://media.example.com/video.mp4",
    })
  })

  it("returns the target-specific error for opaque resource IDs", async () => {
    const response = await app.fetch(
      new Request("https://worker.example/extract", {
        method: "POST",
        headers: { ...authorizedHeaders, "content-type": "application/json" },
        body: JSON.stringify({
          input: { kind: "node", resourceId: "opaque-resource-id" },
        }),
      }),
      environment
    )

    expect(response.status).toBe(PROTOCOL_ERROR_STATUS.UNSUPPORTED_TARGET)
    expect(await response.json()).toMatchObject({
      ok: false,
      error: { code: "UNSUPPORTED_TARGET" },
    })
  })
})
