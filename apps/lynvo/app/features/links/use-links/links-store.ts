import type { SavedLinkApiRecord } from "~shared/api-contracts"
import type { SyncOp, SyncState } from "~shared/realtime-messages"

import type { LinkViewItem } from "~/features/links/types"

import { savedLinkApiRecordToViewItem } from "./link-record"

export interface LinksState {
  readonly items: ReadonlyArray<LinkViewItem>
  readonly version: number
  readonly isLoaded: boolean
}

export interface LinksSnapshot {
  readonly version: number
  readonly links: ReadonlyArray<SavedLinkApiRecord>
}

export interface SyncDelta {
  readonly fromVersion: number
  readonly version: number
  readonly ops: ReadonlyArray<SyncOp>
}

type UpdateItem = (item: LinkViewItem) => LinkViewItem

interface PendingUpdate {
  readonly token: string
  readonly update: UpdateItem
  settledAt: number
}

interface PendingAdd {
  readonly item: LinkViewItem
  serverId?: string
  settledAt: number
}

const TEMPORARY_ID_PREFIX = "temp:"
const UNSETTLED = Number.POSITIVE_INFINITY
const EMPTY_STATE: LinksState = { items: [], version: 0, isLoaded: false }

export const isTemporaryLinkId = (linkId: string | undefined): boolean =>
  Boolean(linkId?.startsWith(TEMPORARY_ID_PREFIX))

const isSameRecord = (
  left: SavedLinkApiRecord,
  right: SavedLinkApiRecord
): boolean =>
  left.updatedAt === right.updatedAt &&
  left.createdAt === right.createdAt &&
  left.title === right.title &&
  left.url === right.url &&
  left.extractionState === right.extractionState &&
  left.extractionError === right.extractionError &&
  left.metaJson === right.metaJson &&
  JSON.stringify(left.artwork) === JSON.stringify(right.artwork)

const byNewest = (left: SavedLinkApiRecord, right: SavedLinkApiRecord) =>
  right.createdAt - left.createdAt || right.id.localeCompare(left.id)

export const createLinksStore = () => {
  let records = new Map<string, SavedLinkApiRecord>()
  let version = 0
  let isLoaded = false
  let state = EMPTY_STATE
  let clearedAt: number | null = null
  const views = new WeakMap<SavedLinkApiRecord, LinkViewItem>()
  const updates = new Map<string, Array<PendingUpdate>>()
  const removals = new Map<string, number>()
  const adds = new Map<string, PendingAdd>()
  const listeners = new Set<() => void>()

  const viewOf = (record: SavedLinkApiRecord): LinkViewItem | undefined => {
    const cached = views.get(record)
    if (cached) {
      return cached
    }
    const view = savedLinkApiRecordToViewItem(record)
    if (view) {
      views.set(record, view)
    }
    return view
  }

  const visibleItems = (): Array<LinkViewItem> => {
    const items: Array<LinkViewItem> = []
    if (clearedAt === null) {
      for (const record of [...records.values()].toSorted(byNewest)) {
        const view = removals.has(record.id) ? undefined : viewOf(record)
        if (view) {
          items.push(
            (updates.get(record.id) ?? []).reduce(
              (item, pending) => pending.update(item),
              view
            )
          )
        }
      }
    }
    const savedUrls = new Set(items.map((item) => item.url))
    const pendingItems = [...adds.values()].flatMap((add) =>
      savedUrls.has(add.item.url)
        ? []
        : [
            add.serverId
              ? Object.assign({}, add.item, { id: add.serverId })
              : add.item,
          ]
    )
    return [...pendingItems.toReversed(), ...items]
  }

  const publish = (): void => {
    const next = visibleItems()
    const isUnchanged =
      next.length === state.items.length &&
      next.every((item, index) => item === state.items[index])
    if (
      isUnchanged &&
      version === state.version &&
      isLoaded === state.isLoaded
    ) {
      return
    }
    state = { items: isUnchanged ? state.items : next, version, isLoaded }
    for (const listener of listeners) {
      listener()
    }
  }

  const dropSettled = (): void => {
    for (const [linkId, pending] of updates) {
      const waiting = pending.filter((update) => update.settledAt > version)
      if (waiting.length === 0) {
        updates.delete(linkId)
      } else if (waiting.length < pending.length) {
        updates.set(linkId, waiting)
      }
    }
    for (const [linkId, settledAt] of removals) {
      if (settledAt <= version) {
        removals.delete(linkId)
      }
    }
    for (const [temporaryId, add] of adds) {
      if (add.settledAt <= version) {
        adds.delete(temporaryId)
      }
    }
    if (clearedAt !== null && clearedAt <= version) {
      clearedAt = null
    }
  }

  const upsert = (record: SavedLinkApiRecord): void => {
    const current = records.get(record.id)
    records.set(
      record.id,
      current && isSameRecord(current, record) ? current : record
    )
  }

  const applyOp = (op: SyncOp): boolean => {
    switch (op.kind) {
      case "links":
        for (const linkId of op.remove) {
          records.delete(linkId)
        }
        op.upsert.forEach(upsert)
        return true
      case "clear":
        records = new Map()
        return true
      case "settings":
        return true
      default:
        return false
    }
  }

  const applySnapshot = (snapshot: LinksSnapshot): boolean => {
    if (isLoaded && snapshot.version < version) {
      return false
    }
    const previous = records
    records = new Map()
    for (const link of snapshot.links) {
      const current = previous.get(link.id)
      records.set(
        link.id,
        current && isSameRecord(current, link) ? current : link
      )
    }
    ;({ version } = snapshot)
    isLoaded = true
    dropSettled()
    publish()
    return true
  }

  const applyDelta = ({
    fromVersion,
    version: nextVersion,
    ops,
  }: SyncDelta): "applied" | "stale" | "gap" => {
    if (isLoaded && nextVersion <= version) {
      return "stale"
    }
    if (!isLoaded || fromVersion !== version) {
      return "gap"
    }
    const previous = new Map(records)
    if (!ops.every(applyOp)) {
      records = previous
      return "gap"
    }
    version = nextVersion
    dropSettled()
    publish()
    return "applied"
  }

  const settle = (
    settledAt: number,
    assign: (settledAt: number) => void
  ): void => {
    assign(settledAt)
    dropSettled()
    publish()
  }

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshotToPersist: (): LinksSnapshot => ({
      version,
      links: [...records.values()],
    }),
    applySnapshot,
    applyDelta,
    applySync: (sync: SyncState): boolean => {
      if (sync.kind === "snapshot") {
        return applySnapshot(sync)
      }
      if (sync.kind === "delta") {
        return applyDelta(sync) !== "gap"
      }
      return isLoaded && sync.version === version
    },
    reset: () => {
      records = new Map()
      version = 0
      isLoaded = false
      clearedAt = null
      updates.clear()
      removals.clear()
      adds.clear()
      publish()
    },
    find: (url: string, linkId?: string): LinkViewItem | undefined =>
      state.items.find(
        (item) =>
          item.url === url && (linkId === undefined || item.id === linkId)
      ) ?? state.items.find((item) => item.url === url),
    beginAdd: (item: LinkViewItem): string => {
      const temporaryId = `${TEMPORARY_ID_PREFIX}${crypto.randomUUID()}`
      adds.set(temporaryId, {
        item: { ...item, id: temporaryId },
        settledAt: UNSETTLED,
      })
      publish()
      return temporaryId
    },
    settleAdd: (
      temporaryId: string,
      serverId: string,
      settledAt: number
    ): void =>
      settle(settledAt, () => {
        const add = adds.get(temporaryId)
        if (add) {
          add.serverId = serverId
          add.settledAt = settledAt
        }
      }),
    cancelAdd: (temporaryId: string): void => {
      adds.delete(temporaryId)
      publish()
    },
    beginUpdate: (linkId: string, update: UpdateItem): string => {
      const token = crypto.randomUUID()
      updates.set(linkId, [
        ...(updates.get(linkId) ?? []),
        { token, update, settledAt: UNSETTLED },
      ])
      publish()
      return token
    },
    settleUpdate: (linkId: string, token: string, settledAt: number): void =>
      settle(settledAt, () => {
        for (const pending of updates.get(linkId) ?? []) {
          if (pending.token === token) {
            pending.settledAt = settledAt
          }
        }
      }),
    cancelUpdate: (linkId: string, token: string): void => {
      const waiting = (updates.get(linkId) ?? []).filter(
        (pending) => pending.token !== token
      )
      updates.set(linkId, waiting)
      dropSettled()
      if (waiting.length === 0) {
        updates.delete(linkId)
      }
      publish()
    },
    beginRemove: (linkIds: ReadonlyArray<string>): void => {
      for (const linkId of linkIds) {
        removals.set(linkId, UNSETTLED)
      }
      publish()
    },
    settleRemove: (linkIds: ReadonlyArray<string>, settledAt: number): void =>
      settle(settledAt, () => {
        for (const linkId of linkIds) {
          removals.set(linkId, settledAt)
        }
      }),
    cancelRemove: (linkIds: ReadonlyArray<string>): void => {
      for (const linkId of linkIds) {
        removals.delete(linkId)
      }
      publish()
    },
    beginClear: (): void => {
      clearedAt = UNSETTLED
      publish()
    },
    settleClear: (settledAt: number): void =>
      settle(settledAt, () => {
        clearedAt = settledAt
      }),
    cancelClear: (): void => {
      clearedAt = null
      publish()
    },
  }
}

export type LinksStore = ReturnType<typeof createLinksStore>
