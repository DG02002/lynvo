import { act, useRef } from "react"
import { createRoot } from "react-dom/client"
import { it, expect, vi, afterEach } from "vitest"

import { useSpatialNavigation } from "~/hooks/use-spatial-navigation"
import { wipeAccountStorage } from "~/lib/browser-storage"
import { schedulePreload } from "~/lib/preload-intent"
import { installApp } from "~/lib/pwa-install"
import {
  getReducedVisualEffectsEnabled,
  setReducedVisualEffectsEnabled,
} from "~/lib/settings/reduced-visual-effects-preference"
import { findNextIndex } from "~/lib/spatial-focus"
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  localStorage.clear()
  delete document.documentElement.dataset.lynvoReducedEffects
})
it("keeps the device override after account removal", async () => {
  expect(getReducedVisualEffectsEnabled()).toBe(false)
  vi.stubGlobal("TVBro", {})
  expect(getReducedVisualEffectsEnabled()).toBe(true)
  setReducedVisualEffectsEnabled(true)
  expect(document.documentElement.dataset.lynvoReducedEffects).toBe("true")
  setReducedVisualEffectsEnabled(false)
  await wipeAccountStorage()
  expect(getReducedVisualEffectsEnabled()).toBe(false)
  expect(document.documentElement.dataset.lynvoReducedEffects).toBeUndefined()
})
it("waits for the last focused item", () => {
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
it("prefers a shared column before falling back", () => {
  const current = { top: 0, left: 0, right: 30, bottom: 30 }
  const side = { top: 31, left: 40, right: 70, bottom: 61 }
  const below = { ...current, top: 40, bottom: 70 }
  expect(findNextIndex([side, below], current, "down")).toBe(1)
  expect(findNextIndex([side], current, "down")).toBe(0)
})
const List = () => {
  const containerRef = useRef<HTMLDivElement>(null)
  useSpatialNavigation({ containerRef, viewKey: "test" })
  return (
    <div ref={containerRef} data-nav-region="list">
      {Array.from({ length: 300 }, (_, index) => (
        <button type="button" key={index} data-nav-key={index}>
          {index}
        </button>
      ))}
    </div>
  )
}
it("moves by index and jumps five rows without measuring every button", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const container = document.createElement("div")
  document.body.insertAdjacentElement("beforeend", container)
  const root = createRoot(container)
  await act(async () => root.render(<List />))
  const buttons = container.querySelectorAll("button")
  buttons[0].focus()
  const reads = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect")
  buttons[0].dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
  )
  expect(document.activeElement).toBe(buttons[1])
  expect(reads.mock.calls.length).toBeLessThanOrEqual(2)
  buttons[1].dispatchEvent(
    new KeyboardEvent("keydown", { key: "PageDown", bubbles: true })
  )
  expect(document.activeElement).toBe(buttons[6])
  await act(async () => root.unmount())
  container.remove()
})

it("consumes the installation prompt once and clears it after installation", async () => {
  const prompt = vi.fn().mockResolvedValue(undefined)
  const offer = () =>
    window.dispatchEvent(
      Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt,
        userChoice: Promise.resolve({ outcome: "accepted" }),
      })
    )
  offer()
  expect(await installApp()).toBe(true)
  expect(await installApp()).toBe(false)
  offer()
  window.dispatchEvent(new Event("appinstalled"))
  expect(await installApp()).toBe(false)
  expect(prompt).toHaveBeenCalledTimes(1)
})
