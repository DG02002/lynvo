import { describe, expect, it } from "vitest"

import { validateBearerCredential } from "../src/index"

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
