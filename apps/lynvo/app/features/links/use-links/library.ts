import { sleep } from "@dg02002/lynvo-plugin-server-protocol"
import { LINK_FILES_REQUEST_LIMIT } from "~shared/api-contracts"
import type { LinkFiles, SavedLinkApiRecord } from "~shared/api-contracts"
import type { ServerMessage } from "~shared/realtime-messages"

import type { LinkViewItem } from "~/features/links/types"
import {
  LIBRARY_HINT_KEY,
  removeStorageItem,
  writeStorageItem,
} from "~/lib/browser-storage"
import {
  readStoredFiles,
  readStoredLibrary,
  writeLibraryChange,
} from "~/lib/library-database"
import { prefersLessData } from "~/lib/prefers-less-data"
import { sendToServer, subscribeToServerMessages } from "~/lib/realtime/client"
import { getSessionUser } from "~/lib/session-store"
import { subscribeToTabMessages, tellOtherTabs } from "~/lib/tab-channel"
import { showErrorToast } from "~/lib/toast-notifications"
import { whenIdle } from "~/lib/when-idle"

import { linksDataApi } from "./api"
import { createLinksStore } from "./links-store"
import type { SyncDelta } from "./links-store"

export const libraryStore = createLinksStore()

interface SavedCopy {
  readonly version: number
  readonly records: ReadonlyMap<string, SavedLinkApiRecord>
  readonly files: ReadonlyMap<string, LinkFiles>
}

const OLD_COPY_KEY_PREFIX = "lynvo-links-snapshot:v1:"
const RESTORE_WAIT_MS = 1500

let savedCopy: SavedCopy | undefined
let restoring: Promise<void> | undefined
let isSaveScheduled = false
let isSaving = false
let pendingFetch: Promise<void> | undefined
const pendingFiles = new Map<string, Promise<void>>()

const compare = <Value>(
  before: ReadonlyMap<string, Value> | undefined,
  after: ReadonlyMap<string, Value>
) => ({
  put: [...after].flatMap(([id, value]) =>
    before?.get(id) === value ? [] : [value]
  ),
  remove: [...(before?.keys() ?? [])].filter((id) => !after.has(id)),
})

const saveCopy = async (): Promise<void> => {
  isSaveScheduled = false
  const userId = getSessionUser()?.userId
  if (!userId || isSaving || !libraryStore.getState().isLoaded) {
    return
  }
  const savedState = libraryStore.getState()
  const next = libraryStore.getCopy()
  const links = compare(savedCopy?.records, next.records)
  const files = compare(savedCopy?.files, next.files)
  if (savedCopy?.version === next.version && files.put.length === 0) {
    return
  }
  isSaving = true
  const outcome = await writeLibraryChange({
    userId,
    version: next.version,
    baseVersion: savedCopy?.version,
    links,
    files: { put: files.put, remove: [...links.remove, ...files.remove] },
  })
  isSaving = false
  savedCopy = outcome === "outdated" ? undefined : next
  if (outcome === "written") {
    writeStorageItem(LIBRARY_HINT_KEY, "1")
  }
  if (libraryStore.getState() !== savedState) {
    scheduleSave()
  }
}

const scheduleSave = (): void => {
  if (!isSaveScheduled) {
    isSaveScheduled = true
    whenIdle(() => void saveCopy())
  }
}

const readSavedLibrary = async (): Promise<void> => {
  const userId = getSessionUser()?.userId
  if (!userId) {
    return
  }
  removeStorageItem(`${OLD_COPY_KEY_PREFIX}${userId}`)
  const stored = await Promise.race([
    readStoredLibrary(userId),
    sleep(RESTORE_WAIT_MS),
  ])
  if (stored && !libraryStore.getState().isLoaded) {
    libraryStore.applySnapshot(stored)
    savedCopy = libraryStore.getCopy()
  }
}

export const restoreLibrary = (): Promise<void> => {
  restoring ??= readSavedLibrary()
  return restoring
}

const fetchLibrary = async (): Promise<void> => {
  try {
    const { links, dataVersion } = await linksDataApi.listSavedLinks()
    libraryStore.applySnapshot({ links, version: dataVersion })
  } catch (error) {
    if (!libraryStore.getState().isLoaded) {
      showErrorToast({
        title: "Couldn’t load saved links",
        actionProps: {
          children: "Retry",
          onClick: () => void refreshLibrary(),
        },
      })
    }
    console.error("Unable to load saved links", error)
  } finally {
    pendingFetch = undefined
  }
}

export const refreshLibrary = (): Promise<void> => {
  pendingFetch ??= fetchLibrary()
  return pendingFetch
}

const readFiles = async (ids: ReadonlyArray<string>): Promise<void> => {
  const isMissing = (id: string) => libraryStore.getFilesState(id) === "missing"
  libraryStore.applyFiles(await readStoredFiles(ids.filter(isMissing)))
  const outdated = ids.filter(
    (id) => libraryStore.getFilesState(id) !== "current"
  )
  if (outdated.length === 0) {
    return
  }
  const batches = Array.from(
    { length: Math.ceil(outdated.length / LINK_FILES_REQUEST_LIMIT) },
    (_, index) =>
      outdated.slice(
        index * LINK_FILES_REQUEST_LIMIT,
        (index + 1) * LINK_FILES_REQUEST_LIMIT
      )
  )
  await Promise.all(
    batches.map(async (batch) =>
      libraryStore.applyFiles(await linksDataApi.listFiles(batch))
    )
  )
  if (ids.some(isMissing)) {
    throw new Error("The saved files are not available")
  }
}

export const loadLinkFiles = async (
  ids: ReadonlyArray<string>
): Promise<void> => {
  const wanted = ids.filter(
    (id) => libraryStore.getFilesState(id) !== "current"
  )
  const unrequested = wanted.filter((id) => !pendingFiles.has(id))
  if (unrequested.length > 0) {
    const reading = readFiles(unrequested).finally(() =>
      unrequested.forEach((id) => pendingFiles.delete(id))
    )
    unrequested.forEach((id) => pendingFiles.set(id, reading))
  }
  await Promise.all(wanted.map((id) => pendingFiles.get(id)))
}

const preloadLinkFiles = (ids: ReadonlyArray<string>): void =>
  void loadLinkFiles(ids).catch(() => undefined)

export const preloadFolderItem = async (
  folderId: string
): Promise<LinkViewItem | undefined> => {
  await loadLinkFiles([folderId]).catch(() => undefined)
  return libraryStore
    .getState()
    .items.find(({ id, isMissingFiles }) => id === folderId && !isMissingFiles)
}

const preloadNewestFolders = (): void => {
  if (!prefersLessData()) {
    preloadLinkFiles(
      libraryStore
        .getState()
        .items.flatMap(({ id, isMissingFiles }) =>
          id && isMissingFiles ? [id] : []
        )
        .slice(0, LINK_FILES_REQUEST_LIMIT)
    )
  }
}

const refreshStaleFiles = (): void => {
  const stale = libraryStore.listStaleFiles()
  if (stale.length > 0) {
    preloadLinkFiles(stale)
  }
}

const applyDelta = (delta: SyncDelta): void => {
  if (libraryStore.applyDelta(delta) === "gap") {
    const { version, isLoaded } = libraryStore.getState()
    if (
      !isLoaded ||
      !sendToServer({ type: "sync.resync", sinceVersion: version })
    ) {
      void refreshLibrary()
    }
  }
}

const receive = (message: ServerMessage): void => {
  if (message.type === "session_hello" || message.type === "sync.state") {
    if (!libraryStore.applySync(message.sync)) {
      void refreshLibrary()
    }
    return
  }
  if (message.type === "sync.delta") {
    const { fromVersion, version, op } = message
    const delta = { fromVersion, version, ops: [op] }
    applyDelta(delta)
    tellOtherTabs({ type: "delta", delta })
  }
}

export const startLibrary = async (): Promise<void> => {
  subscribeToServerMessages(receive)
  subscribeToTabMessages((message) => {
    if (message.type === "delta") {
      applyDelta(message.delta)
    }
  })
  await restoreLibrary()
  libraryStore.subscribe(scheduleSave)
  libraryStore.subscribe(refreshStaleFiles)
  if (!libraryStore.getState().isLoaded) {
    await refreshLibrary()
  }
  whenIdle(preloadNewestFolders)
}
