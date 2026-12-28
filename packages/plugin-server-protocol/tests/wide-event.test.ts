import { describe, expect, it, vi } from "vitest"

import { enrichEvent, withWideEvent } from "../src/wide-event.js"

const seed = {
  event: "http.request",
  requestId: "a",
  service: "test",
  route: "/extract",
} as const

describe("wide event logging", () => {
  it("isolates concurrent requests and keeps failures even with sampling disabled", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {})
    try {
      const gate = Promise.withResolvers<void>()
      const first = withWideEvent(seed, { sampleRate: 0 }, async () => {
        enrichEvent({ source: "one" })
        await gate.promise
        return new Response(null, { status: 503 })
      })
      await withWideEvent(
        { ...seed, requestId: "b" },
        { sampleRate: 0 },
        async () => {
          enrichEvent({ source: "two", ok: false })
          gate.resolve()
        }
      )
      await first
      expect(log).toHaveBeenCalledTimes(2)
      const events = log.mock.calls.map(
        ([line]) => JSON.parse(String(line)) as { requestId: string }
      )
      expect(events).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            requestId: "a",
            source: "one",
            status: 503,
            ok: false,
          }),
          expect.objectContaining({ requestId: "b", source: "two", ok: false }),
        ])
      )
    } finally {
      log.mockRestore()
    }
  })
  it("propagates exceptions and samples out ordinary successful requests", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {})
    try {
      await expect(
        withWideEvent(seed, { sampleRate: 0 }, async () => 42)
      ).resolves.toBe(42)
      expect(log).not.toHaveBeenCalled()
      const failure = new Error("source unavailable")
      await expect(
        withWideEvent(seed, { sampleRate: 0 }, async () => {
          throw failure
        })
      ).rejects.toBe(failure)
      expect(log).toHaveBeenCalledOnce()
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('"errorMessage":"source unavailable"')
      )
    } finally {
      log.mockRestore()
    }
  })
})
