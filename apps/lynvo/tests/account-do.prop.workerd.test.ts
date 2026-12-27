import { runInDurableObject } from "cloudflare:test"
import { env, exports } from "cloudflare:workers"
import {
  array,
  assert,
  asyncProperty,
  constant,
  constantFrom,
  integer,
  nat,
  oneof,
  record,
  scheduler,
} from "fast-check"
import { expect, it } from "vitest"
import type { SavedLinkApiRecord } from "~shared/api-contracts"
import {
  LIBRARY_LIMIT_BYTES,
  LIBRARY_LIMIT_LINKS,
  LINK_LIMIT_BYTES,
} from "~shared/constants"
import type { ServerMessage, SyncOp } from "~shared/realtime-messages"

import { createAccountTables, writeMeta } from "../workers/account-schema"
import { AccountStore } from "../workers/account-store"
import type { SyncDelta } from "../workers/account-store"
import { Library } from "../workers/library"
import type { LinkClaim } from "../workers/library"
import { readLibraryUsage } from "../workers/library-storage"
import { deleteAccount, finishErasure } from "../workers/sessions"
import {
  connect,
  createSession,
  createUser,
  DAY_MS,
  EMPTY_META,
  openRoom,
  saveBody,
} from "./support/account"

const URLS = ["a", "b", "c"].map((name) => `https://files.example/${name}.mkv`)
const urlIndex = nat({ max: URLS.length - 1 })

const applyOp = (
  links: Map<string, SavedLinkApiRecord>,
  op: SyncOp
): "applied" | "resync" => {
  switch (op.kind) {
    case "links":
      for (const link of op.upsert) {
        links.set(link.id, link)
      }
      for (const id of op.remove) {
        links.delete(id)
      }
      return "applied"
    case "clear":
      links.clear()
      return "applied"
    case "resync":
      return "resync"
    default:
      return "applied"
  }
}

const sorted = (links: Iterable<SavedLinkApiRecord>) =>
  [...links].toSorted((a, b) => a.id.localeCompare(b.id))

const replay = (messages: ReadonlyArray<ServerMessage>) => {
  const links = new Map<string, SavedLinkApiRecord>()
  let version = 0
  for (const message of messages) {
    if (message.type === "session_hello" && message.sync.kind === "snapshot") {
      ;({ version } = message.sync)
      links.clear()
      applyOp(links, { kind: "links", upsert: message.sync.links, remove: [] })
    }
    if (message.type === "sync.delta") {
      expect(message.fromVersion).toBe(version)
      expect(message.version).toBe(version + 1)
      ;({ version } = message)
      expect(applyOp(links, message.op)).toBe("applied")
    }
  }
  return { version, links: sorted(links.values()) }
}

const roomChange = oneof(
  record({ kind: constant("save" as const), url: urlIndex }),
  record({ kind: constant("open" as const), url: urlIndex }),
  record({ kind: constant("delete" as const), url: urlIndex }),
  record({ kind: constant("clear" as const) }),
  record({ kind: constant("player" as const) })
)

it("brings every open tab to the server's state in any request order", async () => {
  await assert(
    asyncProperty(
      scheduler(),
      array(roomChange, { minLength: 1, maxLength: 12 }),
      async (order, changes) => {
        const userId = await createUser()
        const { send } = openRoom(userId)
        const readLinks = async () => {
          const response = await send("/api/data/links")
          const { links } = await response.json<{
            links: Array<SavedLinkApiRecord>
          }>()
          return {
            links: sorted(links),
            version: Number(response.headers.get("X-Lynvo-Data-Version")),
          }
        }
        const tabs = await Promise.all([
          connect(userId, { receiverId: "phone" }),
          connect(userId, { receiverId: "laptop" }),
        ])
        tabs[1].close()
        const run = async (change: (typeof changes)[number]) => {
          const operationId = crypto.randomUUID()
          switch (change.kind) {
            case "save":
              return await send(
                "/api/data/links/create-or-update",
                saveBody(URLS[change.url] ?? "", operationId)
              )
            case "clear":
              return await send("/api/data/links/clear", { operationId })
            case "player":
              return await send(
                "/api/settings/player",
                { rangeSupportedPlayerId: "vlc" },
                "PATCH"
              )
            default: {
              const { links } = await readLinks()
              const id =
                links.find((link) => link.url === URLS[change.url])?.id ??
                "missing"
              return change.kind === "delete"
                ? await send("/api/data/links/delete", { operationId, id })
                : await send("/api/data/links/apply-metadata-operation", {
                    operationId,
                    id,
                    operation: {
                      kind: "markOpened",
                      linkUrl: "https://x.example",
                    },
                  })
            }
          }
        }
        const runChange = order.scheduleFunction(run)
        const work = Promise.all(changes.map(runChange))
        await order.waitFor(work)
        for (const response of await work) {
          expect([200, 404]).toContain(response.status)
        }
        const server = await readLinks()
        await tabs[0].until(() =>
          replay(tabs[0].received).version === server.version ? true : undefined
        )
        expect(replay(tabs[0].received)).toEqual(server)
        tabs[0].close()
      }
    ),
    { numRuns: 25 }
  )
})

const openLibrary = async <Result>(
  run: (context: {
    library: Library
    store: AccountStore
    clock: { now: number }
    deltas: Array<SyncDelta>
  }) => Result
) => {
  const name = `library-${crypto.randomUUID()}`
  const stub = exports.UserRealtimeRoom.getByName(name)
  return await runInDurableObject(stub, async (_instance, state) => {
    createAccountTables(state.storage.sql)
    writeMeta(state.storage.sql, "user_id", name)
    writeMeta(state.storage.sql, "data_version", 1)
    const clock = { now: 1_800_000_000_000 }
    const deltas: Array<SyncDelta> = []
    const store = new AccountStore(
      state.storage,
      () => clock.now,
      (delta) => deltas.push(delta)
    )
    const result = run({ library: new Library(store), store, clock, deltas })
    await state.storage.deleteAll()
    return result
  })
}

const attempt = <Result>(run: () => Result): Result | undefined => {
  try {
    return run()
  } catch {
    return undefined
  }
}

const libraryChange = oneof(
  {
    weight: 4,
    arbitrary: record({
      kind: constant("save" as const),
      url: nat({ max: 24 }),
      titleBytes: constantFrom(10, 100_000, 200_000, LINK_LIMIT_BYTES + 1),
      queued: constantFrom(true, false),
    }),
  },
  record({ kind: constant("claim" as const) }),
  record({ kind: constant("defer" as const), claim: nat({ max: 5 }) }),
  record({ kind: constant("complete" as const), claim: nat({ max: 5 }) }),
  record({ kind: constant("fail" as const), claim: nat({ max: 5 }) }),
  record({ kind: constant("remove" as const), url: nat({ max: 24 }) }),
  record({
    kind: constant("wait" as const),
    ms: integer({ min: 1, max: DAY_MS * 9 }),
  }),
  record({ kind: constant("expire" as const) })
)

const entry = { at: 1, outcome: "complete" as const }

it("keeps the library inside its limits and settles each claim at most once", async () => {
  await assert(
    asyncProperty(
      array(libraryChange, { minLength: 10, maxLength: 60 }),
      async (changes) => {
        await openLibrary(({ library, store, clock, deltas }) => {
          const claims: Array<LinkClaim> = []
          const settled = new Set<string>()
          const settleOnce = (claim: LinkClaim, wasSettled: boolean) => {
            const key = `${claim.id}:${claim.leaseExpiresAt}:${claim.attempt}`
            if (wasSettled) {
              expect(settled.has(key)).toBe(false)
              settled.add(key)
            }
          }
          for (const change of changes) {
            clock.now += 1
            const before = readLibraryUsage(store.sql)
            const versionBefore = store.readVersion()
            const claim =
              "claim" in change
                ? claims[claims.length - 1 - change.claim]
                : undefined
            const { url } = { url: 0, ...change }
            const address = `https://files.example/${url}.mkv`
            const rowBefore = claim && library.read(claim.id)
            switch (change.kind) {
              case "save": {
                const saved = attempt(() =>
                  library.save({
                    operationId: crypto.randomUUID(),
                    url: address,
                    title: "x".repeat(change.titleBytes),
                    metaJson: EMPTY_META,
                    queued: change.queued,
                  })
                )
                const claimed =
                  saved?.claimedId && library.claimFor(saved.claimedId)
                if (claimed) {
                  claims.push(claimed)
                }
                break
              }
              case "claim":
                claims.push(...library.claimDue(3))
                break
              case "defer":
                if (claim) {
                  const wasSettled = library.defer(claim, {
                    resumeNodeId: "step-2",
                    delayMs: 1000,
                    entry,
                  })
                  settleOnce(claim, wasSettled)
                  if (wasSettled) {
                    expect(library.read(claim.id)).toMatchObject({
                      meta_json: rowBefore?.meta_json,
                      resume_node_id: "step-2",
                      extraction_state: "queued",
                    })
                  }
                }
                break
              case "complete":
                if (claim) {
                  settleOnce(
                    claim,
                    library.complete(claim, { extractedLinks: [] }, entry)
                  )
                }
                break
              case "fail":
                if (claim) {
                  settleOnce(
                    claim,
                    library.fail(claim, { message: "x", entry })
                  )
                }
                break
              case "remove":
                library.remove(
                  crypto.randomUUID(),
                  library
                    .list()
                    .flatMap((link) => (link.url === address ? [link.id] : []))
                )
                break
              case "wait":
                clock.now += change.ms
                break
              default:
                library.deleteExpired()
            }
            const after = readLibraryUsage(store.sql)
            expect(
              after.bytes <= Math.max(LIBRARY_LIMIT_BYTES, before.bytes)
            ).toBe(true)
            expect(after.links).toBeLessThanOrEqual(LIBRARY_LIMIT_LINKS)
            expect(store.readVersion()).toBe(
              versionBefore +
                deltas.filter(({ version }) => version > versionBefore).length
            )
          }
          for (const link of library.list()) {
            expect(
              new TextEncoder().encode(link.title + link.metaJson).byteLength
            ).toBeLessThanOrEqual(LINK_LIMIT_BYTES)
          }
        })
      }
    ),
    { numRuns: 40 }
  )
})

it("stops at 1,000 links but always lets the library shrink", async () => {
  await openLibrary(({ library, store }) => {
    const save = (index: number) =>
      library.save({
        operationId: `operation-${index}`,
        url: `https://files.example/${index}`,
        metaJson: EMPTY_META,
        queued: false,
      })
    store.sql.exec(
      `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 999)
       INSERT INTO links (id, url, meta_json, created_at, updated_at, expires_at)
       SELECT 'link-' || i, 'https://files.example/' || i, ?, 1, 1, 9e15 FROM n`,
      EMPTY_META
    )
    expect(() => save(1000)).toThrow("1001 of 1000")
    expect(save(5).result.id).toBe("link-5")
    library.remove("remove-1", ["link-7"])
    expect(save(1000).result.id).not.toBe("")
  })
})

it("sends a delta or a full copy that always rebuilds the current library", async () => {
  await openLibrary(({ library, store, clock, deltas }) => {
    const views = new Map([[1, sorted(library.list())]])
    for (let index = 0; index < 260; index += 1) {
      clock.now += 1
      const url = `https://files.example/${index % 7}`
      if (index % 11 === 0) {
        library.clear(`clear-${index}`)
      } else {
        library.save({
          operationId: `save-${index}`,
          url,
          title: `Title ${index}`,
          metaJson: EMPTY_META,
          queued: false,
        })
      }
      views.set(store.readVersion(), sorted(library.list()))
    }
    const current = sorted(library.list())
    const kinds = new Set<string>()
    for (const [version, view] of views) {
      const sync = store.syncSince(version, library.list)
      kinds.add(sync.kind)
      const links = new Map(view.map((link) => [link.id, link]))
      if (sync.kind === "delta") {
        for (const op of sync.ops) {
          applyOp(links, op)
        }
      }
      expect(
        sync.kind === "snapshot" ? sorted(sync.links) : sorted(links.values())
      ).toEqual(current)
    }
    expect(kinds).toEqual(new Set(["snapshot", "delta", "up_to_date"]))
    expect(deltas.at(-1)?.version).toBe(store.readVersion())
  })
})

it("leaves nothing behind when requests race an account deletion", async () => {
  await assert(
    asyncProperty(
      scheduler(),
      array(constantFrom("save", "list", "socket", "hydrate"), {
        minLength: 1,
        maxLength: 6,
      }),
      constantFrom(true, false),
      async (order, requests, failsOnce) => {
        const userId = await createUser()
        await createSession(userId)
        const { stub, send } = openRoom(userId)
        const run = async (request: (typeof requests)[number]) => {
          switch (request) {
            case "save":
              await send(
                "/api/data/links/create-or-update",
                saveBody(URLS[0] ?? "")
              )
              break
            case "socket":
              await connect(userId).catch(() => undefined)
              break
            case "hydrate":
              await stub.ensureHydrated(userId)
              break
            default:
              await send("/api/data/links")
          }
        }
        let failuresLeft = failsOnce ? 1 : 0
        const rooms = {
          getByName: () => ({
            eraseAll: async () => {
              if (failuresLeft > 0) {
                failuresLeft -= 1
                throw new Error("The room is unreachable")
              }
              await stub.eraseAll()
            },
          }),
        }
        const work = Promise.all([
          order.schedule(Promise.resolve()).then(() =>
            deleteAccount(env, rooms, {
              userId,
              confirmEmail: `${userId}@example.com`,
            })
          ),
          ...requests.map(order.scheduleFunction(run)),
        ])
        await order.waitFor(work)
        const pending = await env.DB.prepare(
          "SELECT user_id FROM pending_erasures WHERE user_id = ?1"
        )
          .bind(userId)
          .first()
        expect(pending !== null).toBe(failsOnce)
        if (failsOnce) {
          await finishErasure(env.DB, rooms, userId)
        }
        expect((await send("/api/data/links")).status).toBe(401)
        const tables = await runInDurableObject(stub, (_instance, state) =>
          state.storage.sql
            .exec(
              "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'links'"
            )
            .toArray()
        )
        expect(tables).toEqual([])
      }
    ),
    { numRuns: 25 }
  )
})
