import { readStorageItem, writeStorageItem } from "~/lib/browser-storage"
import { switchToNewestWorker } from "~/lib/service-worker"

const RELOADED_AT_KEY = "lynvo:chunk-reload"
const RELOAD_WINDOW_MS = 60_000
const ASSET_PATH = /\/assets\/[^\s"')]+/

const hasReloadedRecently = (): boolean =>
  Date.now() - Number(readStorageItem(RELOADED_AT_KEY, "sessionStorage") ?? 0) <
  RELOAD_WINDOW_MS

const replaceStoredFailure = async (assetPath: string): Promise<boolean> => {
  try {
    const response = await fetch(assetPath, { cache: "reload" })
    return response.ok
  } catch {
    return false
  }
}

const updateWorker = async (): Promise<void> => {
  try {
    await switchToNewestWorker()
  } catch (error) {
    console.warn("Unable to update the service worker", error)
  }
}

const reloadOnce = async (assetPath: string | undefined): Promise<void> => {
  if (assetPath) {
    await replaceStoredFailure(assetPath)
  }
  await updateWorker()
  if (!hasReloadedRecently()) {
    writeStorageItem(RELOADED_AT_KEY, String(Date.now()), "sessionStorage")
    window.location.reload()
  }
}

export const recoverFromMissingChunks = (): void => {
  window.addEventListener("vite:preloadError", (event) => {
    if (hasReloadedRecently()) {
      return
    }
    event.preventDefault()
    void reloadOnce(ASSET_PATH.exec(event.payload.message)?.[0])
  })
}
