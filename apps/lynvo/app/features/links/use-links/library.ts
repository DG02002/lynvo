import {
  integer,
  list,
  struct,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { SavedLinkApiRecordSchema } from "~shared/api-contracts"
import type { ServerMessage } from "~shared/realtime-messages"

import { readStorageJson, writeStorageItem } from "~/lib/browser-storage"
import {
  realtimeStatusStore,
  sendToServer,
  subscribeToServerMessages,
} from "~/lib/realtime/client"
import { getSessionUser } from "~/lib/session-store"
import { subscribeToTabMessages, tellOtherTabs } from "~/lib/tab-channel"
import { whenIdle } from "~/lib/when-idle"

import { linksDataApi } from "./api"
import { createLinksStore } from "./links-store"
import type { SyncDelta } from "./links-store"
import { createLinksMutations } from "./mutations"

const SNAPSHOT_STORAGE_PREFIX = "lynvo-links-snapshot:v1:"

const storedSnapshotSchema = struct({
  version: integer,
  links: list(SavedLinkApiRecordSchema),
})

const snapshotKey = (userId: string): string =>
  `${SNAPSHOT_STORAGE_PREFIX}${userId}`

export const libraryStore = createLinksStore()

let isPersistScheduled = false
let persistedVersion: number | undefined
let pendingFetch: Promise<void> | undefined

const persistSnapshot = (): void => {
  isPersistScheduled = false
  const userId = getSessionUser()?.userId
  const { isLoaded, version } = libraryStore.getState()
  if (!userId || !isLoaded || version === persistedVersion) {
    return
  }
  if (
    writeStorageItem(
      snapshotKey(userId),
      JSON.stringify(libraryStore.getSnapshotToPersist())
    )
  ) {
    persistedVersion = version
  }
}

const schedulePersist = (): void => {
  if (!isPersistScheduled) {
    isPersistScheduled = true
    whenIdle(persistSnapshot)
  }
}

export const restoreLibrary = (): void => {
  const userId = getSessionUser()?.userId
  const snapshot = userId
    ? readStorageJson(snapshotKey(userId), storedSnapshotSchema)
    : undefined
  if (snapshot) {
    persistedVersion = snapshot.version
    libraryStore.applySnapshot(snapshot)
  }
}

const fetchLibrary = async (): Promise<void> => {
  try {
    const { links, dataVersion } = await linksDataApi.listSavedLinks()
    libraryStore.applySnapshot({ links, version: dataVersion })
  } catch (error) {
    console.error("Unable to load saved links", error)
  } finally {
    pendingFetch = undefined
  }
}

export const refreshLibrary = (): Promise<void> => {
  pendingFetch ??= fetchLibrary()
  return pendingFetch
}

const requestResync = (): void => {
  if (!sendToServer({ type: "sync.resync" })) {
    void refreshLibrary()
  }
}

const applyDelta = (delta: SyncDelta): void => {
  if (libraryStore.applyDelta(delta) === "gap") {
    requestResync()
  }
}

const receive = (message: ServerMessage): void => {
  switch (message.type) {
    case "session_hello":
      if (!libraryStore.applySync(message.sync)) {
        requestResync()
      }
      break
    case "sync.snapshot":
      libraryStore.applySnapshot(message)
      break
    case "sync.delta": {
      const { fromVersion, version, op } = message
      const delta = { fromVersion, version, ops: [op] }
      applyDelta(delta)
      tellOtherTabs({ type: "delta", delta })
      break
    }
    default:
      break
  }
}

export const startLibrary = (): void => {
  restoreLibrary()
  subscribeToServerMessages(receive)
  subscribeToTabMessages((message) => {
    if (message.type === "delta") {
      libraryStore.applyDelta(message.delta)
    }
  })
  libraryStore.subscribe(schedulePersist)
  window.addEventListener("pagehide", persistSnapshot)
}

let mutationChain: Promise<unknown> = Promise.resolve()

const runExclusive = <Result>(
  operation: () => Promise<Result>
): Promise<Result> => {
  const execution = mutationChain.then(operation, operation)
  mutationChain = execution.catch(() => undefined)
  return execution
}

export const libraryActions = createLinksMutations({
  store: libraryStore,
  runExclusive,
  onUnsynced: () => {
    if (realtimeStatusStore.getSnapshot() !== "connected") {
      void refreshLibrary()
    }
  },
})
