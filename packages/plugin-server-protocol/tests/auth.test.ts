import { describe, expect, it } from "vitest"

import { isKeylessLocalRequest, validateBearerCredential } from "../src/index"

const requestWithAuthorization = (authorization?: string) =>
  new Request("https://plugin.example/verify", {
    headers: authorization ? { Authorization: authorization } : undefined,
  })

describe("validateBearerCredential", () => {
  it("accepts the configured credential", async () => {
    expect(
      await validateBearerCredential(
        requestWithAuthorization("Bearer secret-key"),
        "secret-key"
      )
    ).toBe(true)
  })

  it("rejects missing, malformed, and wrong credentials", async () => {
    expect(
      await validateBearerCredential(requestWithAuthorization(), "secret-key")
    ).toBe(false)
    expect(
      await validateBearerCredential(
        requestWithAuthorization("Basic secret-key"),
        "secret-key"
      )
    ).toBe(false)
    expect(
      await validateBearerCredential(
        requestWithAuthorization("Bearer wrong-key"),
        "secret-key"
      )
    ).toBe(false)
  })

  it("accepts a case-insensitive Bearer scheme and repeated whitespace", async () => {
    expect(
      await validateBearerCredential(
        requestWithAuthorization("bEaReR\tsecret-key"),
        "secret-key"
      )
    ).toBe(true)
  })
})

describe("isKeylessLocalRequest", () => {
  const isKeyless = (
    url: string,
    environment?: string,
    headers?: Readonly<Record<string, string>>
  ) => isKeylessLocalRequest(new Request(url, { headers }), environment)

  it("accepts a localhost request without a key in development", () => {
    expect(isKeyless("http://localhost:8787/usage", "development")).toBe(true)
  })

  it.each(["production", "preview", "", undefined])(
    "refuses localhost when the environment is %s",
    (environment) => {
      expect(isKeyless("http://localhost:8787/usage", environment)).toBe(false)
    }
  )

  it.each([
    "https://plugin.example/usage",
    "http://192.168.1.20:8787/usage",
    "http://localhost.example/usage",
  ])("refuses %s in development", (url) => {
    expect(isKeyless(url, "development")).toBe(false)
  })

  it("leaves a key that was sent to the key check", () => {
    const headers = { Authorization: "Bearer wrong-key" }
    expect(
      isKeyless("http://localhost:8787/usage", "development", headers)
    ).toBe(false)
  })

  it("refuses requests that another website started", () => {
    const headers = { "Sec-Fetch-Site": "cross-site" }
    expect(
      isKeyless("http://localhost:8787/usage", "development", headers)
    ).toBe(false)
  })
})
