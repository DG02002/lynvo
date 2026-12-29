import { useSyncExternalStore } from "react"

import { readStorageItem, writeStorageItem } from "../browser-storage"
import { getIsTvBroAndroidTv } from "../client-profile"
import { subscribeToDevelopmentSettings } from "../development-settings"
import { REDUCED_VISUAL_EFFECTS_STORAGE_KEY } from "../storage-keys"
const listeners = new Set<() => void>()
export const getReducedVisualEffectsEnabled = () => {
  const stored = readStorageItem(REDUCED_VISUAL_EFFECTS_STORAGE_KEY)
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
  writeStorageItem(REDUCED_VISUAL_EFFECTS_STORAGE_KEY, String(enabled))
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
    if (!event.key || event.key === REDUCED_VISUAL_EFFECTS_STORAGE_KEY) {
      notify()
    }
  })
}
export const useReducedVisualEffects = () =>
  useSyncExternalStore(subscribe, getReducedVisualEffectsEnabled, () => false)
