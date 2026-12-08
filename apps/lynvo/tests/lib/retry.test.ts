import { describe, expect, it } from "vitest"

import { parseRetryAfterMs } from "../../shared/retry"

describe("Retry-After parser", () => {
  it("parses numeric, HTTP-date, and clamped values as milliseconds", () => {
    expect(parseRetryAfterMs("12", 1_000)).toBe(12_000)
    expect(parseRetryAfterMs("-1", 1_000)).toBe(0)
    expect(parseRetryAfterMs(new Date(13_000).toUTCString(), 1_000)).toBe(
      12_000
    )
    expect(parseRetryAfterMs(new Date(500).toUTCString(), 1_000)).toBe(0)
    expect(parseRetryAfterMs("not-a-delay", 1_000)).toBeUndefined()
  })
})
