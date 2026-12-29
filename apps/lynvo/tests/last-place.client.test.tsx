import { afterEach, expect, it, vi } from "vitest"

import { PREPARE_NEXT_EVENT } from "~/lib/navigation-keys"
vi.mock("~/lib/session-store", () => ({
  getSessionUser: () => ({ userId: "owner" }),
}))
const key = "lynvo-last-place:v1"
afterEach(() => {
  localStorage.removeItem(key)
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.resetModules()
})
it.each([
  [13, "", false],
  [1, "?other", false],
  [1, "", true],
] as const)(
  "checks age %i hours and query %s before consuming a place",
  async (hours, query, valid) => {
    vi.useFakeTimers()
    localStorage.setItem(
      key,
      JSON.stringify({
        time: Date.now(),
        userId: "owner",
        view: "library",
        focus: "item",
        address: location.pathname + query,
        scroll: 10,
      })
    )
    vi.advanceTimersByTime(hours * 3_600_000)
    const { consumePlace } = await import("~/lib/last-place")
    expect(consumePlace("library")?.focus).toBe(valid ? "item" : undefined)
    expect(consumePlace("library")).toBeUndefined()
  }
)
it("prepares only the next sibling of a connected playback row", async ({
  onTestFinished,
}) => {
  const { trackPlace, beforePlayback } = await import("~/lib/last-place")
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible")
  const host = document.createElement("div")
  document.body.insertAdjacentElement("beforeend", host)
  const stop = trackPlace(host, "library")
  onTestFinished(() => {
    stop()
    host.remove()
  })
  const prepare = vi.fn()
  const row = document.createElement("button")
  row.dataset.prefetchRow = ""
  row.dataset.navKey = "item"
  const next = document.createElement("div")
  next.dataset.prefetchRow = ""
  next.addEventListener(PREPARE_NEXT_EVENT, prepare)
  host.insertAdjacentElement("beforeend", row)
  host.insertAdjacentElement("beforeend", next)
  row.focus()
  beforePlayback()
  document.dispatchEvent(new Event("visibilitychange"))
  expect(prepare).toHaveBeenCalledOnce()
  beforePlayback()
  window.dispatchEvent(new Event("pagehide"))
  expect(JSON.parse(localStorage.getItem(key) ?? "null")).toMatchObject({
    played: true,
    focus: "item",
  })
  row.remove()
  document.dispatchEvent(new Event("visibilitychange"))
  expect(prepare).toHaveBeenCalledOnce()
})
