import { sleep } from "@dg02002/lynvo-plugin-server-protocol"
import type { Decoder } from "@dg02002/lynvo-plugin-server-protocol/decoder"

import { closeLibraryDatabase, LIBRARY_DATABASE_NAME } from "./library-database"
import { REDUCED_VISUAL_EFFECTS_STORAGE_KEY } from "./storage-keys"

type StorageKind = "localStorage" | "sessionStorage"

const openStorage = (kind: StorageKind): Storage | undefined => {
  try {
    return globalThis.window === undefined ? undefined : window[kind]
  } catch {
    return undefined
  }
}

export const readStorageItem = (
  key: string,
  kind: StorageKind = "localStorage"
): string | null => {
  try {
    return openStorage(kind)?.getItem(key) ?? null
  } catch {
    return null
  }
}

export const writeStorageItem = (
  key: string,
  value: string,
  kind: StorageKind = "localStorage"
): boolean => {
  try {
    const storage = openStorage(kind)
    storage?.setItem(key, value)
    return storage !== undefined
  } catch {
    return false
  }
}

export const removeStorageItem = (
  key: string,
  kind: StorageKind = "localStorage"
): void => {
  try {
    openStorage(kind)?.removeItem(key)
  } catch {
    return
  }
}

export const readStorageJson = <Value>(
  key: string,
  schema: Decoder<Value>
): Value | undefined => {
  const raw = readStorageItem(key)
  if (raw === null) {
    return undefined
  }
  try {
    const decoded = schema.decode(JSON.parse(raw))
    return decoded.ok ? decoded.success : undefined
  } catch {
    return undefined
  }
}

const DEVICE_KEYS = new Set([
  "theme",
  "lynvo-theme",
  REDUCED_VISUAL_EFFECTS_STORAGE_KEY,
])

const isAccountKey = (key: string): boolean =>
  key.startsWith("lynvo") &&
  !DEVICE_KEYS.has(key) &&
  !key.startsWith("lynvo:development:")

export const LIBRARY_HINT_KEY = "lynvo-library-saved"

const deleteLibraryDatabase = async (): Promise<void> => {
  await closeLibraryDatabase().catch(() => undefined)
  const deletion = indexedDB.deleteDatabase(LIBRARY_DATABASE_NAME)
  const { promise, resolve } = Promise.withResolvers<void>()
  deletion.addEventListener("success", () => resolve())
  deletion.addEventListener("error", () => resolve())
  await promise
}

export const wipeAccountStorage = async (): Promise<void> => {
  const deletion = deleteLibraryDatabase().catch(() => undefined)
  for (const kind of ["localStorage", "sessionStorage"] as const) {
    try {
      const storage = openStorage(kind)
      const keys = Array.from({ length: storage?.length ?? 0 }, (_, index) =>
        storage?.key(index)
      )
      for (const key of keys) {
        if (key && isAccountKey(key)) {
          storage?.removeItem(key)
        }
      }
    } catch {
      continue
    }
  }
  await Promise.race([deletion, sleep(1000)])
}
