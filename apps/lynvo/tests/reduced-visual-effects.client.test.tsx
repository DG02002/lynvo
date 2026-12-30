import { act } from "react"
import { createRoot } from "react-dom/client"
import { it, expect, vi } from "vitest"

import { GeneralSettings } from "~/features/site/settings/general-settings"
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

it("asks before turning on, and turns off at once", async ({
  onTestFinished,
}) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const host = document.createElement("div")
  document.body.insertAdjacentElement("beforeend", host)
  const root = createRoot(host)
  onTestFinished(async () => {
    await act(async () => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
    localStorage.clear()
  })
  await act(async () => root.render(<GeneralSettings />))
  const label = [...host.querySelectorAll("[id]")].find(
    ({ textContent }) => textContent === "Reduced visual effects"
  )
  const toggle = () =>
    act(async () =>
      host
        .querySelector<HTMLElement>(
          `[role=switch][aria-labelledby="${label?.id}"]`
        )
        ?.click()
    )
  const answer = (name: string) =>
    act(async () =>
      [...document.querySelectorAll<HTMLElement>("[role=alertdialog] button")]
        .find(({ textContent }) => textContent === name)
        ?.click()
    )

  await toggle()
  expect(document.querySelector("[role=alertdialog]")?.textContent).toContain(
    "Android TV browsers"
  )
  expect(getReducedVisualEffectsEnabled()).toBe(false)
  await answer("Cancel")
  expect(getReducedVisualEffectsEnabled()).toBe(false)

  await toggle()
  await answer("Reduce effects")
  expect(getReducedVisualEffectsEnabled()).toBe(true)
  await toggle()
  expect(getReducedVisualEffectsEnabled()).toBe(false)
})
