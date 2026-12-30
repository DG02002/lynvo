import { afterEach, expect, it, vi } from "vitest"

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
it("remembers the focused row when playback starts", async ({
  onTestFinished,
}) => {
  const { trackPlace, rememberPlace } = await import("~/lib/last-place")
  const host = document.createElement("div")
  document.body.insertAdjacentElement("beforeend", host)
  const stop = trackPlace(host, "library")
  onTestFinished(() => {
    stop()
    host.remove()
  })
  const row = document.createElement("button")
  row.dataset.navKey = "item"
  host.insertAdjacentElement("beforeend", row)
  row.focus()
  rememberPlace()
  expect(JSON.parse(localStorage.getItem(key) ?? "null")).toMatchObject({
    view: "library",
    focus: "item",
  })
})
