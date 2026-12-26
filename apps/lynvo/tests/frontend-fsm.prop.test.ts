import {
  array,
  assert,
  constantFrom,
  integer,
  nat,
  oneof,
  property,
  record,
} from "fast-check"
import { expect, it } from "vitest"
import type { SavedLinkApiRecord } from "~shared/api-contracts"
import type { SyncOp } from "~shared/realtime-messages"

import { createPlaybackLock } from "~/features/links/use-link-actions/playback-lock"
import { savedLinkApiRecordToViewItem } from "~/features/links/use-links/link-record"
import { createLinksStore } from "~/features/links/use-links/links-store"
import type { SyncDelta } from "~/features/links/use-links/links-store"

const LINK_COUNT = 5
const EMPTY_META = JSON.stringify({
  schemaVersion: 3,
  source: {},
  extraction: { extractedLinks: [] },
  playback: { openedUrls: [] },
})

const createRecord = (index: number, revision: number): SavedLinkApiRecord => ({
  id: `link-${index}`,
  url: `https://files.example/${index}.mkv`,
  title: `Film ${index} revision ${revision}`,
  metaJson: EMPTY_META,
  createdAt: index,
  updatedAt: revision,
})

const serverStep = record({
  kind: constantFrom(
    "save" as const,
    "save" as const,
    "remove" as const,
    "clear" as const,
    "settings" as const
  ),
  index: nat({ max: LINK_COUNT - 1 }),
})
const delivery = oneof(
  record({ kind: constantFrom("next" as const), frame: nat() }),
  record({ kind: constantFrom("any" as const), frame: nat() }),
  record({ kind: constantFrom("skip" as const), frame: nat() })
)

interface ServerStep {
  readonly kind: "save" | "remove" | "clear" | "settings"
  readonly index: number
}

const createServer = (steps: ReadonlyArray<ServerStep>) => {
  const history = [new Map<string, SavedLinkApiRecord>()]
  const frames = steps.map(({ kind, index }, position): SyncDelta => {
    const links = new Map(history.at(-1))
    const link = createRecord(index, position + 1)
    let op: SyncOp = { kind: "settings", scope: "player" }
    if (kind === "save") {
      links.set(link.id, link)
      op = { kind: "links", upsert: [link], remove: [] }
    } else if (kind === "remove") {
      links.delete(link.id)
      op = { kind: "links", upsert: [], remove: [link.id] }
    } else if (kind === "clear") {
      links.clear()
      op = { kind: "clear" }
    }
    history.push(links)
    return { fromVersion: position, version: position + 1, ops: [op] }
  })
  return {
    frames,
    titlesAt: (version: number) =>
      sortTitles(
        [...(history[version]?.values() ?? [])].map(({ title }) => title)
      ),
    snapshotAt: (version: number) => ({
      version,
      links: [...(history[version]?.values() ?? [])],
    }),
  }
}

const sortTitles = (
  titles: ReadonlyArray<string | null | undefined>
): ReadonlyArray<string> =>
  titles
    .map((title) => title ?? "")
    .toSorted((left, right) => left.localeCompare(right))

const visibleTitles = (store: ReturnType<typeof createLinksStore>) =>
  sortTitles(store.getState().items.map(({ title }) => title))

it("shows exactly what the server had at its version, whatever order updates arrive in", async () => {
  await assert(
    property(
      array(serverStep, { maxLength: 30 }),
      array(delivery, { maxLength: 60 }),
      (steps, deliveries) => {
        const server = createServer(steps)
        const store = createLinksStore()
        store.applySnapshot(server.snapshotAt(0))
        let position = 0
        for (const { kind, frame } of deliveries) {
          const chosen = kind === "any" ? frame % (steps.length + 1) : position
          position += kind === "any" ? 0 : 1
          const delta = kind === "skip" ? undefined : server.frames[chosen]
          const before = store.getState().version
          const outcome = delta ? store.applyDelta(delta) : "stale"
          const { version } = store.getState()
          expect(version).toBeGreaterThanOrEqual(before)
          expect(outcome === "applied").toBe(version > before)
          expect(outcome === "stale").toBe(!delta || delta.version <= before)
          expect(visibleTitles(store)).toEqual(server.titlesAt(version))
        }
        store.applySnapshot(server.snapshotAt(steps.length))
        expect(store.getState().version).toBe(steps.length)
        expect(visibleTitles(store)).toEqual(server.titlesAt(steps.length))
      }
    )
  )
})

type LocalStore = ReturnType<typeof createLinksStore>

interface LocalAccount {
  readonly store: LocalStore
  readonly links: Map<string, SavedLinkApiRecord>
  version: number
}

interface PendingChange {
  readonly op: SyncOp | undefined
  readonly settle: (version: number) => void
  readonly cancel: () => void
}

const startChange = {
  add: ({ store }: LocalAccount, link: SavedLinkApiRecord): PendingChange => {
    const item = savedLinkApiRecordToViewItem(link)
    if (!item) {
      throw new Error("The record is not readable.")
    }
    const temporaryId = store.beginAdd(item)
    expect(
      store.getState().items.filter(({ url }) => url === link.url)
    ).toHaveLength(1)
    return {
      op: { kind: "links", upsert: [link], remove: [] },
      settle: (version) => store.settleAdd(temporaryId, link.id, version),
      cancel: () => store.cancelAdd(temporaryId),
    }
  },
  rename: (
    { store, links }: LocalAccount,
    link: SavedLinkApiRecord
  ): PendingChange => {
    const token = store.beginUpdate(link.id, (item) => ({
      ...item,
      title: link.title ?? undefined,
    }))
    return {
      op: links.has(link.id)
        ? { kind: "links", upsert: [link], remove: [] }
        : undefined,
      settle: (version) => store.settleUpdate(link.id, token, version),
      cancel: () => store.cancelUpdate(link.id, token),
    }
  },
  remove: (
    { store }: LocalAccount,
    { id }: SavedLinkApiRecord
  ): PendingChange => {
    store.beginRemove([id])
    expect(store.getState().items.map((item) => item.id)).not.toContain(id)
    return {
      op: { kind: "links", upsert: [], remove: [id] },
      settle: (version) => store.settleRemove([id], version),
      cancel: () => store.cancelRemove([id]),
    }
  },
  clear: ({ store }: LocalAccount): PendingChange => {
    store.beginClear()
    expect(store.getState().items).toEqual([])
    return {
      op: { kind: "clear" },
      settle: store.settleClear,
      cancel: store.cancelClear,
    }
  },
}

const commitToServer = (account: LocalAccount, op: SyncOp): SyncDelta => {
  if (op.kind === "clear") {
    account.links.clear()
  }
  if (op.kind === "links") {
    op.remove.forEach((id) => account.links.delete(id))
    op.upsert.forEach((link) => account.links.set(link.id, link))
  }
  const fromVersion = account.version
  account.version += 1
  return { fromVersion, version: account.version, ops: [op] }
}

const localStep = record({
  kind: constantFrom(
    "add" as const,
    "rename" as const,
    "remove" as const,
    "clear" as const
  ),
  index: nat({ max: LINK_COUNT - 1 }),
  isAccepted: constantFrom(true, false),
  isServerFirst: constantFrom(true, false),
})

it("keeps local changes visible until the server answers, then matches the server", async () => {
  await assert(
    property(array(localStep, { maxLength: 25 }), (steps) => {
      const store = createLinksStore()
      const account: LocalAccount = { store, links: new Map(), version: 0 }
      store.applySnapshot({ version: 0, links: [] })
      for (const { kind, index, isAccepted, isServerFirst } of steps) {
        const link = createRecord(index, account.version + 1)
        const change = startChange[kind](account, link)
        if (isAccepted && change.op) {
          const delta = commitToServer(account, change.op)
          const finish = [
            () => store.applyDelta(delta),
            () => change.settle(delta.version),
          ]
          for (const step of isServerFirst ? finish : finish.toReversed()) {
            step()
          }
        } else {
          change.cancel()
        }
        expect(visibleTitles(store)).toEqual(
          sortTitles([...account.links.values()].map(({ title }) => title))
        )
      }
    })
  )
})

it("starts one playback at a time and frees itself after the handoff", async () => {
  const press = record({
    wait: integer({ min: 0, max: 4000 }),
    outcome: constantFrom("accepted", "failed", "waiting"),
  })
  await assert(
    property(array(press, { maxLength: 30 }), (presses) => {
      let time = 0
      let waitingSince: number | undefined
      let acceptedAt = Number.NEGATIVE_INFINITY
      const lock = createPlaybackLock({ now: () => time })
      for (const { wait, outcome } of presses) {
        time += wait
        const isFree = waitingSince === undefined && time - acceptedAt >= 2500
        expect(lock.tryLock()).toBe(isFree)
        if (!isFree && waitingSince === undefined) {
          continue
        }
        waitingSince = undefined
        if (outcome === "waiting") {
          waitingSince = time
        } else if (outcome === "accepted") {
          lock.holdBriefly()
          acceptedAt = time
        } else {
          lock.release()
          acceptedAt = Number.NEGATIVE_INFINITY
        }
      }
    })
  )
})
