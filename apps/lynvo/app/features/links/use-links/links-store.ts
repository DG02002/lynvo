import type {
  ExtractedLink,
  LinkDebugLogEntry,
  LinkViewItem,
} from "~/features/links/types"

export interface LinksSnapshotStore {
  getSnapshot: () => Array<LinkViewItem>
  getVersion: () => number
  shouldFetchVersion: (expectedVersion?: number, force?: boolean) => boolean
  hasServerSnapshot: () => boolean
  subscribe: (listener: () => void) => () => void
  applyServerSnapshot: (items: Array<LinkViewItem>, version: number) => boolean
  beginAdd: (item: LinkViewItem) => LinkViewItem & { readonly id: string }
  settleAdd: (temporaryId: string, serverId: string, version: number) => void
  discardPendingAdd: (temporaryId: string) => void
  findVisibleItemByUrl: (
    itemUrl: string,
    itemId?: string
  ) => LinkViewItem | undefined
  beginUpdate: (
    linkId: string,
    updateItem: (item: LinkViewItem) => LinkViewItem | undefined
  ) => LinkViewItem | undefined
  beginRemove: (linkId: string) => boolean
  beginRemoveMany: (linkIds: ReadonlyArray<string>) => Array<string>
  settleRemove: (
    linkIds: ReadonlyArray<string>,
    settledAtVersion: number
  ) => void
  cancelRemove: (linkIds: ReadonlyArray<string>) => void
  beginClear: () => void
  resetOverlayToServerSnapshot: () => void
}

declare global {
  interface LinkMetadataOperation {
    kind:
      | "markOpened"
      | "cacheMirrors"
      | "removeExtractedLink"
      | "replaceExtraction"
      | "appendDebugLog"
      | "setArtwork"
    linkUrl?: string
    linkKey?: string
    lazyItemUrl?: string
    mirrors?: Array<ExtractedLink>
    expectedExtraction?: Array<ExtractedLink>
    extractedLinks?: Array<ExtractedLink>
    debugLogEntry?: LinkDebugLogEntry
    selectionFinalized?: boolean
    providerId?: number
    title?: string
    year?: number
    mediaKind?: "movie" | "tv"
  }
}

interface PendingEntry {
  kind: "add" | "update" | "remove"
  settledAtVersion: number
  item?: LinkViewItem
}

const TEMPORARY_ID_PREFIX = "temp:"

export const shouldFetchLinksVersion = (
  currentVersion: number,
  expectedVersion?: number,
  force = false
): boolean =>
  force || (expectedVersion !== undefined && expectedVersion > currentVersion)

const haveSameServerItems = (
  currentItems: Array<LinkViewItem>,
  nextItems: Array<LinkViewItem>
): boolean =>
  currentItems.length === nextItems.length &&
  currentItems.every((currentItem, index) => {
    const nextItem = nextItems[index]
    if (!nextItem) {
      return false
    }
    return (
      currentItem.id === nextItem.id &&
      currentItem.url === nextItem.url &&
      currentItem.timestamp === nextItem.timestamp &&
      currentItem.updatedAt === nextItem.updatedAt &&
      currentItem.title === nextItem.title
    )
  })

const createTemporaryLinkId = (): string =>
  `${TEMPORARY_ID_PREFIX}${crypto.randomUUID()}`

export const isTemporaryLinkId = (linkId: string | undefined): boolean =>
  Boolean(linkId?.startsWith(TEMPORARY_ID_PREFIX))

export const createLinksSnapshotStore = (
  initialItems?: Array<LinkViewItem>,
  initialVersion = 0
): LinksSnapshotStore => {
  let version = initialVersion
  let hasServerSnapshot = initialItems !== undefined
  let settledItems = (initialItems ?? []).filter((item) => Boolean(item.id))
  let clearedFromVersion: number | null = null
  const pendingEntries = new Map<string, PendingEntry>()
  const pendingAddOrder: Array<string> = []
  const listeners = new Set<() => void>()

  const publish = () => {
    listeners.forEach((listener) => listener())
  }

  const deriveBaseItems = (): Array<LinkViewItem> => {
    if (clearedFromVersion !== null) {
      return []
    }
    return settledItems.flatMap((item) => {
      if (!item.id) {
        return []
      }
      const entry = pendingEntries.get(item.id)
      if (entry?.kind === "remove") {
        return []
      }
      if (entry?.kind === "update" && entry.item) {
        return [{ ...entry.item, id: item.id }]
      }
      return [item]
    })
  }

  const deriveVisibleItems = (): Array<LinkViewItem> => {
    const baseItems = deriveBaseItems()
    const baseUrls = new Set(baseItems.map((item) => item.url))
    const temporaryItems = pendingAddOrder.flatMap((temporaryId) => {
      const entry = pendingEntries.get(temporaryId)
      if (entry?.kind !== "add" || !entry.item) {
        return []
      }
      if (baseUrls.has(entry.item.url)) {
        return []
      }
      return [entry.item]
    })
    return [...temporaryItems, ...baseItems]
  }

  let visibleItems = deriveVisibleItems()

  const republish = () => {
    visibleItems = deriveVisibleItems()
    publish()
  }

  const forgetEntry = (entryId: string, entry: PendingEntry) => {
    pendingEntries.delete(entryId)
    if (entry.kind === "add") {
      const orderIndex = pendingAddOrder.indexOf(entryId)
      if (orderIndex !== -1) {
        pendingAddOrder.splice(orderIndex, 1)
      }
    }
  }

  const dropSettledEntries = () => {
    for (const [entryId, entry] of pendingEntries) {
      if (version >= entry.settledAtVersion) {
        forgetEntry(entryId, entry)
      }
    }
    if (clearedFromVersion !== null && version >= clearedFromVersion + 1) {
      clearedFromVersion = null
    }
  }

  return {
    getSnapshot: () => visibleItems,
    getVersion: () => version,
    shouldFetchVersion: (expectedVersion, force) =>
      shouldFetchLinksVersion(version, expectedVersion, force),
    hasServerSnapshot: () => hasServerSnapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    applyServerSnapshot: (items, snapshotVersion) => {
      if (snapshotVersion < version) {
        return false
      }
      hasServerSnapshot = true
      const nextSettledItems = items.filter((item) => Boolean(item.id))
      if (
        snapshotVersion === version &&
        haveSameServerItems(settledItems, nextSettledItems)
      ) {
        return true
      }
      version = snapshotVersion
      settledItems = nextSettledItems
      dropSettledEntries()
      republish()
      return true
    },
    beginAdd: (item) => {
      const temporaryId = createTemporaryLinkId()
      const temporaryItem = { ...item, id: temporaryId }
      pendingEntries.set(temporaryId, {
        kind: "add",
        settledAtVersion: version + 1,
        item: temporaryItem,
      })
      pendingAddOrder.push(temporaryId)
      republish()
      return temporaryItem
    },
    settleAdd: (temporaryId, serverId, responseVersion) => {
      const entry = pendingEntries.get(temporaryId)
      if (entry?.kind !== "add" || !entry.item) {
        return
      }
      pendingEntries.delete(temporaryId)
      const orderIndex = pendingAddOrder.indexOf(temporaryId)
      if (orderIndex !== -1) {
        pendingAddOrder.splice(orderIndex, 1)
      }
      const settledItem = { ...entry.item, id: serverId }
      if (!settledItems.some((item) => item.id === serverId)) {
        settledItems = [settledItem, ...settledItems]
      }
      pendingEntries.set(serverId, {
        kind: "update",
        settledAtVersion: Math.max(responseVersion, version),
        item: settledItem,
      })
      republish()
    },
    discardPendingAdd: (temporaryId) => {
      const entry = pendingEntries.get(temporaryId)
      if (entry) {
        forgetEntry(temporaryId, entry)
        republish()
      }
    },
    findVisibleItemByUrl: (itemUrl, itemId) => {
      const candidates = visibleItems.filter((item) => item.url === itemUrl)
      const matchedCandidate = candidates.find((candidate) =>
        itemId ? candidate.id === itemId : Boolean(candidate.id)
      )
      return matchedCandidate ?? candidates[0]
    },
    beginUpdate: (linkId, updateItem) => {
      const currentItem = visibleItems.find((item) => item.id === linkId)
      if (!currentItem) {
        return undefined
      }
      const updatedItem = updateItem(currentItem)
      if (!updatedItem) {
        return undefined
      }
      pendingEntries.set(linkId, {
        kind: "update",
        settledAtVersion: version + 1,
        item: updatedItem,
      })
      republish()
      return updatedItem
    },
    beginRemove: (linkId) => {
      if (!visibleItems.some((item) => item.id === linkId)) {
        return false
      }
      pendingEntries.set(linkId, {
        kind: "remove",
        settledAtVersion: version + 1,
      })
      republish()
      return true
    },
    beginRemoveMany: (linkIds) => {
      const hiddenIds = linkIds.filter((linkId) =>
        visibleItems.some((item) => item.id === linkId)
      )
      for (const linkId of hiddenIds) {
        pendingEntries.set(linkId, {
          kind: "remove",
          settledAtVersion: Number.POSITIVE_INFINITY,
        })
      }
      if (hiddenIds.length > 0) {
        republish()
      }
      return hiddenIds
    },
    settleRemove: (linkIds, settledAtVersion) => {
      let forgotEntry = false
      for (const linkId of linkIds) {
        const entry = pendingEntries.get(linkId)
        if (entry?.kind !== "remove") {
          continue
        }
        if (version >= settledAtVersion) {
          forgetEntry(linkId, entry)
          forgotEntry = true
        } else {
          entry.settledAtVersion = settledAtVersion
        }
      }
      if (forgotEntry) {
        republish()
      }
    },
    cancelRemove: (linkIds) => {
      let cancelled = false
      for (const linkId of linkIds) {
        const entry = pendingEntries.get(linkId)
        if (entry?.kind === "remove") {
          forgetEntry(linkId, entry)
          cancelled = true
        }
      }
      if (cancelled) {
        republish()
      }
    },
    beginClear: () => {
      pendingEntries.clear()
      pendingAddOrder.splice(0)
      clearedFromVersion = version
      republish()
    },
    resetOverlayToServerSnapshot: () => {
      if (pendingEntries.size === 0 && clearedFromVersion === null) {
        return
      }
      pendingEntries.clear()
      pendingAddOrder.splice(0)
      clearedFromVersion = null
      republish()
    },
  }
}

const clientLinksSnapshotStores = new Map<string, LinksSnapshotStore>()

export const getLinksSnapshotStore = (
  userId: string,
  initialItems?: Array<LinkViewItem>,
  initialVersion = 0
): LinksSnapshotStore => {
  if (!globalThis.window) {
    return createLinksSnapshotStore(initialItems, initialVersion)
  }

  const existingStore = clientLinksSnapshotStores.get(userId)
  if (existingStore) {
    return existingStore
  }

  const store = createLinksSnapshotStore(initialItems, initialVersion)
  clientLinksSnapshotStores.set(userId, store)
  return store
}

export const clearLinksSnapshotStores = (userId?: string): void => {
  if (userId) {
    clientLinksSnapshotStores.delete(userId)
    return
  }
  clientLinksSnapshotStores.clear()
}
