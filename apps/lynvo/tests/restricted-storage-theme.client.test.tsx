import { afterEach, expect, it, vi } from "vitest"

import { readStorageItem, writeStorageItem } from "~/lib/browser-storage"
import { applyTheme, setThemePreference } from "~/lib/theme"

afterEach(() => {
  vi.unstubAllGlobals()
  document.documentElement.className = ""
})

const blockStorage = () => {
  const read = () => {
    throw new DOMException("Storage is blocked.", "SecurityError")
  }
  vi.stubGlobal("matchMedia", () => ({ matches: true }))
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    get: read,
  })
}

it("follows the system theme when the browser blocks storage", () => {
  blockStorage()
  expect(readStorageItem("lynvo-theme")).toBeNull()
  expect(writeStorageItem("lynvo-theme", "light")).toBe(false)
  applyTheme()
  expect(document.documentElement.classList.contains("dark")).toBe(true)
  setThemePreference("light")
  expect(document.documentElement.style.colorScheme).toBe("dark")
})
