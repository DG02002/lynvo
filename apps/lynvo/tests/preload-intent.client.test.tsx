import { it, expect, vi } from "vitest"

import { schedulePreload } from "~/lib/preload-intent"

it("waits for the last focused item", ({ onTestFinished }) => {
  onTestFinished(() => {
    vi.useRealTimers()
  })
  vi.useFakeTimers()
  const load = vi.fn()
  for (let index = 0; index < 50; index += 1) {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }))
    schedulePreload(load)
    vi.advanceTimersByTime(30)
  }
  expect(load).not.toHaveBeenCalled()
  vi.advanceTimersByTime(170)
  expect(load).toHaveBeenCalledTimes(1)
})
