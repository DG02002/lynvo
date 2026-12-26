import { useSyncExternalStore } from "react"

import { readStorageItem, writeStorageItem } from "./browser-storage"

export interface BrowserPreference<Value extends string | boolean> {
  readonly get: () => Value
  readonly set: (value: Value) => void
  readonly use: () => Value
}

export const createBrowserPreference = <Value extends string | boolean>({
  key,
  fallback,
  parse,
}: {
  readonly key: string
  readonly fallback: Value
  readonly parse: (raw: string) => Value | undefined
}): BrowserPreference<Value> => {
  const listeners = new Set<() => void>()
  const get = (): Value => {
    const raw = readStorageItem(key)
    return raw === null ? fallback : (parse(raw) ?? fallback)
  }
  const subscribe = (listener: () => void) => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === key) {
        listener()
      }
    }
    listeners.add(listener)
    window.addEventListener("storage", handleStorage)
    return () => {
      listeners.delete(listener)
      window.removeEventListener("storage", handleStorage)
    }
  }
  return {
    get,
    set: (value) => {
      writeStorageItem(key, String(value))
      for (const listener of listeners) {
        listener()
      }
    },
    use: () => useSyncExternalStore(subscribe, get, () => fallback),
  }
}

export const parseBooleanPreference = (raw: string): boolean | undefined => {
  if (raw === "true") {
    return true
  }
  return raw === "false" ? false : undefined
}
