import { useSyncExternalStore } from "react"

import { readStorageItem, writeStorageItem } from "../browser-storage"
import { getIsTvBroAndroidTv } from "../client-profile"
import { subscribeToDevelopmentSettings } from "../development-settings"
const key = "lynvo:reduced-visual-effects"
const listeners = new Set<() => void>()
export const getReducedVisualEffectsEnabled = () => {
  const stored = readStorageItem(key)
  return stored === "true" || (stored !== "false" && getIsTvBroAndroidTv())
}
export const syncReducedVisualEffectsAttribute = () => {
  if (getReducedVisualEffectsEnabled()) {
    document.documentElement.dataset.lynvoReducedEffects = "true"
  } else {
    delete document.documentElement.dataset.lynvoReducedEffects
  }
}
const notify = () => {
  syncReducedVisualEffectsAttribute()
  for (const listener of listeners) {
    listener()
  }
}
export const setReducedVisualEffectsEnabled = (enabled: boolean) => {
  writeStorageItem(key, String(enabled))
  notify()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  const stop = subscribeToDevelopmentSettings(listener)
  return () => {
    listeners.delete(listener)
    stop()
  }
}
if (globalThis.window !== undefined) {
  window.addEventListener("storage", (event) => {
    if (!event.key || event.key === key) {
      notify()
    }
  })
}
export const useReducedVisualEffects = () =>
  useSyncExternalStore(subscribe, getReducedVisualEffectsEnabled, () => false)
