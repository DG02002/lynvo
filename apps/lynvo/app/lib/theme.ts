import { useSyncExternalStore } from "react"

import { readStorageItem, writeStorageItem } from "./browser-storage"

export type ThemePreference = "dark" | "light" | "system"

const THEME_STORAGE_KEY = "lynvo-theme"
const LEGACY_THEME_STORAGE_KEY = "theme"
const THEME_EVENT = "lynvo:theme-changed"
const DARK_QUERY = "(prefers-color-scheme: dark)"

const getThemePreference = (): ThemePreference => {
  const stored =
    readStorageItem(THEME_STORAGE_KEY) ??
    readStorageItem(LEGACY_THEME_STORAGE_KEY)
  return stored === "dark" || stored === "light" ? stored : "system"
}

const getResolvedTheme = (): "dark" | "light" => {
  const preference = getThemePreference()
  if (preference !== "system") {
    return preference
  }
  return matchMedia(DARK_QUERY).matches ? "dark" : "light"
}

export const applyTheme = (): void => {
  const theme = getResolvedTheme()
  const root = document.documentElement
  root.classList.toggle("dark", theme === "dark")
  root.style.colorScheme = theme
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "dark" ? "#000000" : "#ffffff")
}

export const setThemePreference = (preference: ThemePreference): void => {
  writeStorageItem(THEME_STORAGE_KEY, preference)
  applyTheme()
  window.dispatchEvent(new Event(THEME_EVENT))
}

const subscribe = (notify: () => void) => {
  window.addEventListener(THEME_EVENT, notify)
  window.addEventListener("storage", notify)
  return () => {
    window.removeEventListener(THEME_EVENT, notify)
    window.removeEventListener("storage", notify)
  }
}

export const useThemePreference = (): ThemePreference =>
  useSyncExternalStore(subscribe, getThemePreference, () => "system")

export const followSystemTheme = (): void => {
  matchMedia(DARK_QUERY).addEventListener("change", () => {
    applyTheme()
    window.dispatchEvent(new Event(THEME_EVENT))
  })
  window.addEventListener("storage", (event) => {
    if (event.key === THEME_STORAGE_KEY) {
      applyTheme()
    }
  })
}
