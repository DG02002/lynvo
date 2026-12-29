import { it, expect, vi } from "vitest"

import { installApp } from "~/lib/pwa-install"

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
