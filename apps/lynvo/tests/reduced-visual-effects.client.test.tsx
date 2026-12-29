import { it, expect, vi } from "vitest"

import { wipeAccountStorage } from "~/lib/browser-storage"
import {
  getReducedVisualEffectsEnabled,
  setReducedVisualEffectsEnabled,
} from "~/lib/settings/reduced-visual-effects-preference"

it("keeps the device override after account removal", async ({
  onTestFinished,
}) => {
  onTestFinished(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })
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
