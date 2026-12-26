import { env } from "cloudflare:workers"
import { Effect, Layer, ManagedRuntime } from "effect"
import { describe, expect, it, vi } from "vitest"

import type { ExtractedLink } from "../../app/features/links/types"
const runtimeModule = await import("../../app/lib/effect/runtime")
import { ExtractionService } from "../../app/lib/effect/services/extraction-service"
import {
  EMPTY_LINK_METADATA_JSON,
  LINKS_MAX_COUNT,
} from "../../workers/constants"
import {
  executeOwnedWrite,
  getDataVersion,
} from "../../workers/d1/data-version"
import {
  claimNextSavedLinkExtraction,
  enqueueSavedLinkExtraction,
  getSavedLinkQueueError,
  requeuePendingSavedLinkExtraction,
  settleSavedLinkExtraction,
} from "../../workers/d1/link-extraction-queue"
import {
  applySavedLinkMetadataOperation,
  clearSavedLinks,
  cleanupSavedLinkCommandOperations,
  createOrUpdateSavedLink,
  deleteExpiredLinksForUser,
  deleteSavedLinkById,
  deleteSavedLinksByIds,
  listSavedLinksWithDataVersion,
  sweepExpiredLinks,
  updateSavedLinkMeta,
} from "../../workers/d1/links"
import { getSavedLinkExtractionCredential } from "../../workers/d1/saved-link-extraction-credentials"
import {
  calculateAppOwnedStorageUsage,
  getStorageLedger,
} from "../../workers/d1/storage-ledger"
import { updateUserStorageRetentionDays } from "../../workers/d1/users"
import { processSavedLinkExtraction } from "../../workers/link-extraction-runner"
import { createDataChangedRecorder } from "../support/realtime-notifications"
import { createUserFactory } from "../support/worker-fixtures"
import { createD1OwnershipReadPause } from "./d1-ownership-race"

const NOW = 1_750_000_000_000
const DAY_MS = 24 * 60 * 60 * 1000

const createUser = createUserFactory(
  env.DB,
  NOW,
  () => "links-test@example.com"
)

const playableLink: ExtractedLink & { nodeKey: string } = {
  nodeKey: "file:one",
  url: "https://media.example/one.mp4",
  label: "One",
  type: "file",
  mediaNodeKind: "playable",
}

const metadataJson = () =>
  JSON.stringify({
    schemaVersion: 3,
    source: {},
    extraction: { extractedLinks: [playableLink] },
    playback: { openedUrls: [], resolvedMirrors: {} },
  })

const emptyMetadataJson = () =>
  JSON.stringify({
    schemaVersion: 3,
    source: {},
    extraction: { extractedLinks: [] },
    playback: { openedUrls: [], resolvedMirrors: {} },
  })

const seedLinksAtCapacity = async (userId: string): Promise<string> => {
  const seedPrefix = `link-seed-${crypto.randomUUID()}`
  const seedStatements: Array<D1PreparedStatement> = []
  for (let index = 0; index < LINKS_MAX_COUNT; index += 1) {
    seedStatements.push(
      env.DB.prepare(
        "INSERT INTO links (id, user_id, url, title, meta_json, opened_at, created_at, updated_at, expires_at) VALUES (?1, ?2, ?3, NULL, ?4, NULL, ?5, ?5, ?6)"
      ).bind(
        `${seedPrefix}-${index}`,
        userId,
        `https://example.com/${seedPrefix}-${index}`,
        EMPTY_LINK_METADATA_JSON,
        NOW + index * 1000,
        NOW + index * 1000 + 30 * DAY_MS
      )
    )
  }
  const batchChunkSize = 100
  for (
    let batchOffset = 0;
    batchOffset < seedStatements.length;
    batchOffset += batchChunkSize
  ) {
    await env.DB.batch(
      seedStatements.slice(batchOffset, batchOffset + batchChunkSize)
    )
  }
  return seedPrefix
}

const expectLedgerMatchesInventory = async (userId: string) => {
  const [ledger, inventory] = await Promise.all([
    getStorageLedger(env.DB, userId),
    calculateAppOwnedStorageUsage(env.DB, userId),
  ])
  expect(ledger).toMatchObject(inventory)
}

type SavedLinkOperationPausePoint = "after-reservation" | "before-completion"

const createSavedLinkOperationPause = (
  database: D1Database,
  operationId: string,
  pausePoint: SavedLinkOperationPausePoint
) => {
  let pauseReached!: () => void
  const pauseReachedPromise = new Promise<void>((resolve) => {
    pauseReached = resolve
  })
  let resume!: () => void
  const resumePromise = new Promise<void>((resolve) => {
    resume = resolve
  })
  const targetStatements = new WeakSet()
  const prepare = database.prepare.bind(database)
  const batch = database.batch.bind(database)
  const targetQuery =
    pausePoint === "after-reservation"
      ? "INSERT INTO link_command_operations"
      : "UPDATE link_command_operations"
  const isTargetStatement = (statement: D1PreparedStatement): boolean =>
    targetStatements.has(statement)
  const markTargetStatement = (
    query: string,
    statement: D1PreparedStatement,
    values: Array<unknown>
  ): void => {
    if (
      query.includes(targetQuery) &&
      values.some((value) => value === operationId)
    ) {
      targetStatements.add(statement)
    }
  }
  // SAFETY: the public D1 functions exercised here use only prepare and batch;
  // both methods delegate to the real database below.
  const pausedDatabase = {
    prepare(query: string): D1PreparedStatement {
      const statement = prepare(query)
      if (!query.includes(targetQuery)) {
        return statement
      }
      // SAFETY: targeted statements only call bind before entering batch; the
      // returned bound statement is the real D1 statement passed to the database.
      const decorated = {
        bind(...values: Array<unknown>) {
          const bound = statement.bind(...values)
          markTargetStatement(query, bound, values)
          return bound
        },
      }
      return new Proxy(statement, {
        get(_target, key) {
          if (key === "bind") {
            return decorated.bind
          }
          throw new Error("Expected bind")
        },
      })
    },
    async batch(statements: Array<D1PreparedStatement>) {
      const isTargetBatch = statements.some(isTargetStatement)
      if (isTargetBatch && pausePoint === "before-completion") {
        pauseReached()
        await resumePromise
      }
      const results = await batch(statements)
      if (isTargetBatch && pausePoint === "after-reservation") {
        pauseReached()
        await resumePromise
      }
      return results
    },
  }
  return {
    database: new Proxy(database, {
      get(_target, key) {
        if (key === "prepare") {
          return pausedDatabase.prepare
        }
        if (key === "batch") {
          return pausedDatabase.batch
        }
        throw new Error("Unexpected D1 method")
      },
    }),
    waitForPause: async (originalPromise: Promise<unknown>): Promise<void> => {
      const outcome = await Promise.race([
        pauseReachedPromise.then(() => "paused" as const),
        originalPromise.then(
          () => "original-finished" as const,
          () => "original-finished" as const
        ),
      ])
      if (outcome === "original-finished") {
        throw new Error(
          `Saved link operation pause did not observe ${pausePoint}`
        )
      }
    },
    resume,
  }
}

const runSavedLinkOperationRace = async <Original, Retry>(
  database: D1Database,
  operationId: string,
  executeOriginal: (database: D1Database) => Promise<Original>,
  executeRetry: () => Promise<Retry>,
  pausePoint: SavedLinkOperationPausePoint = "after-reservation"
): Promise<{ original: Original; racingRetry: Retry }> => {
  const pause = createSavedLinkOperationPause(database, operationId, pausePoint)
  const originalPromise = executeOriginal(pause.database)
  let racingRetry!: Retry
  try {
    await pause.waitForPause(originalPromise)
    racingRetry = await executeRetry()
  } finally {
    pause.resume()
  }
  return { original: await originalPromise, racingRetry }
}

describe("d1 links", () => {
  it("records the request id generated by the extraction runner", async () => {
    const user = await createUser()
    const queued = await enqueueSavedLinkExtraction(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: `runner:enqueue:${crypto.randomUUID()}`,
      url: "https://source.example/runner-request-id",
      title: "Runner request ID",
      now: NOW,
    })
    const extract = vi.fn(() => Effect.succeed({ links: [playableLink] }))
    const service = ExtractionService.of({
      extract,
      getMetadata: () => Effect.die(new Error("Unexpected metadata request")),
    })
    const runtime = ManagedRuntime.make(
      Layer.succeed(ExtractionService, service)
    )
    // SAFETY: the runner's extraction effect requires only this mocked service.
    const getRuntimeSpy = vi
      .spyOn(runtimeModule, "getRuntime")
      .mockReturnValue(runtime as ReturnType<typeof runtimeModule.getRuntime>)

    try {
      if (!queued.id) {
        throw new Error("Expected queued link ID")
      }
      await expect(
        processSavedLinkExtraction(env, env.DB, queued.id)
      ).resolves.toBe(true)

      const snapshot = await listSavedLinksWithDataVersion(env.DB, user.id, NOW)
      const metadata: { debugLog: Array<{ requestId: string }> } = JSON.parse(
        snapshot.results[0]?.metaJson ?? ""
      )
      const requestId = expect.stringContaining(
        `background-link-extraction:${queued.id}:1:`
      )

      expect(extract).toHaveBeenCalledWith(
        expect.objectContaining({ requestId })
      )
      expect(metadata.debugLog.at(-1)?.requestId).toEqual(requestId)
    } finally {
      getRuntimeSpy.mockRestore()
      await runtime.dispose()
    }
  })

  it("creates once when an operation is replayed after a lost response", async () => {
    const user = await createUser()
    const command = {
      operationId: "create:one",
      url: "https://example.com/one",
      title: "One",
      meta: emptyMetadataJson(),
      now: NOW,
    }
    const first = await createOrUpdateSavedLink(env.DB, user.id, command)
    const retry = await createOrUpdateSavedLink(env.DB, user.id, command)
    const snapshot = await listSavedLinksWithDataVersion(env.DB, user.id, NOW)
    expect(retry.id).toBe(first.id)
    expect(retry.replayed).toBe(true)
    expect(first.replayed).toBe(false)
    expect(snapshot.results).toHaveLength(1)
  })

  it("applies the user's retention cutoff inside the list snapshot read", async () => {
    const user = await createUser()
    await updateUserStorageRetentionDays(env.DB, user.id, {
      days: 7,
      now: NOW,
    })
    const seedPrefix = `retention-cutoff-${crypto.randomUUID()}`
    const seedLink = (suffix: string, createdAt: number) =>
      env.DB.prepare(
        "INSERT INTO links (id, user_id, url, title, meta_json, opened_at, created_at, updated_at, expires_at) VALUES (?1, ?2, ?3, NULL, ?4, NULL, ?5, ?5, ?6)"
      ).bind(
        `${seedPrefix}-${suffix}`,
        user.id,
        `https://example.com/${seedPrefix}-${suffix}`,
        EMPTY_LINK_METADATA_JSON,
        createdAt,
        createdAt + 30 * DAY_MS
      )
    await env.DB.batch([
      seedLink("fresh", NOW),
      seedLink("stale", NOW - 8 * DAY_MS),
    ])

    const snapshot = await listSavedLinksWithDataVersion(env.DB, user.id, NOW)
    expect(snapshot.results.map((link) => link.url)).toEqual([
      `https://example.com/${seedPrefix}-fresh`,
    ])
  })

  it("does not report an in-flight metadata mutation as completed", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "in-flight:update:create",
      url: "https://example.com/in-flight-update",
      meta: emptyMetadataJson(),
      now: NOW,
    })
    const input = {
      operationId: "in-flight:update",
      id: created.id ?? "",
      meta: metadataJson(),
      now: NOW + 1000,
    }
    const { original, racingRetry } = await runSavedLinkOperationRace(
      env.DB,
      input.operationId,
      (database) => updateSavedLinkMeta(database, user.id, input),
      () => updateSavedLinkMeta(env.DB, user.id, input)
    )

    expect(racingRetry.success).toBe(false)
    expect(racingRetry.replayed).toBe(false)
    expect(original.success).toBe(true)
    await expect(
      updateSavedLinkMeta(env.DB, user.id, input)
    ).resolves.toMatchObject({
      success: true,
      replayed: true,
    })
  })

  it("does not return a missing id for an in-flight create-or-update replay", async () => {
    const user = await createUser()
    const input = {
      operationId: "in-flight:create",
      url: "https://example.com/in-flight-create",
      title: "In flight",
      meta: emptyMetadataJson(),
      now: NOW,
    }
    const { original, racingRetry } = await runSavedLinkOperationRace(
      env.DB,
      input.operationId,
      (database) => createOrUpdateSavedLink(database, user.id, input),
      () => createOrUpdateSavedLink(env.DB, user.id, input)
    )

    expect(racingRetry.id).toBeNull()
    expect(racingRetry.replayed).toBe(false)
    expect(original.id).toBeDefined()
    expect(original.replayed).toBe(false)
    await expect(
      createOrUpdateSavedLink(env.DB, user.id, input)
    ).resolves.toMatchObject({
      id: original.id,
      replayed: true,
    })
  })

  it("retries a concurrent same-URL create after SQLite reports its composite unique conflict", async () => {
    const user = await createUser()
    const firstInput = {
      operationId: "concurrent-url:first",
      url: "https://example.com/concurrent-url",
      title: "First",
      meta: emptyMetadataJson(),
      now: NOW,
    }
    const pause = createD1OwnershipReadPause(env.DB, {
      queryFragment: "FROM links WHERE user_id = ?1 AND url = ?2",
      rowId: user.id,
      label: "Concurrent same-URL Saved link create",
    })
    const firstPromise = createOrUpdateSavedLink(
      pause.database,
      user.id,
      firstInput
    )

    let second: Awaited<typeof firstPromise> | undefined
    try {
      await pause.waitForRead(firstPromise)
      second = await createOrUpdateSavedLink(env.DB, user.id, {
        ...firstInput,
        operationId: "concurrent-url:second",
        title: "Second",
        now: NOW + 1000,
      })

      await expect(
        env.DB.prepare(
          "INSERT INTO links (id, user_id, url, meta_json, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)"
        )
          .bind(
            `duplicate-${crypto.randomUUID()}`,
            user.id,
            firstInput.url,
            emptyMetadataJson(),
            NOW
          )
          .run()
      ).rejects.toMatchObject({
        message: expect.stringContaining(
          "UNIQUE constraint failed: links.user_id, links.url"
        ),
      })
    } finally {
      pause.resume()
    }

    const first = await firstPromise
    expect(first.id).toBe(second?.id)
    expect(first.replayed).toBe(false)
    expect(second?.replayed).toBe(false)
    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 1000
    )
    expect(snapshot.results).toHaveLength(1)
    expect(snapshot.results[0]).toMatchObject({
      id: second?.id,
      title: "First",
      updatedAt: NOW,
    })
  })

  it("does not complete an empty clear before a concurrent create", async () => {
    const user = await createUser()
    const clearOperationId = "in-flight:clear"
    const { original: clearResult } = await runSavedLinkOperationRace(
      env.DB,
      clearOperationId,
      (database) =>
        clearSavedLinks(database, user.id, {
          operationId: clearOperationId,
          now: NOW,
        }),
      () =>
        createOrUpdateSavedLink(env.DB, user.id, {
          operationId: "in-flight:clear:create",
          url: "https://example.com/in-flight-clear",
          meta: emptyMetadataJson(),
          now: NOW + 1000,
        }),
      "before-completion"
    )

    expect(clearResult).toMatchObject({
      success: true,
      replayed: false,
      deletedLinks: 1,
    })
    await expect(
      listSavedLinksWithDataVersion(env.DB, user.id, NOW + 1000)
    ).resolves.toMatchObject({ results: [] })
  })

  it("clears links committed before a non-empty clear transaction", async () => {
    const user = await createUser()
    await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "in-flight:non-empty-clear:initial",
      url: "https://example.com/in-flight-non-empty-clear-initial",
      meta: emptyMetadataJson(),
      now: NOW,
    })

    const clearOperationId = "in-flight:non-empty-clear"
    const { original: clearResult } = await runSavedLinkOperationRace(
      env.DB,
      clearOperationId,
      (database) =>
        clearSavedLinks(database, user.id, {
          operationId: clearOperationId,
          now: NOW + 1000,
        }),
      () =>
        createOrUpdateSavedLink(env.DB, user.id, {
          operationId: "in-flight:non-empty-clear:create",
          url: "https://example.com/in-flight-non-empty-clear-created",
          meta: emptyMetadataJson(),
          now: NOW + 2000,
        }),
      "before-completion"
    )

    expect(clearResult).toMatchObject({
      success: true,
      replayed: false,
      deletedLinks: 2,
    })
    await expect(
      listSavedLinksWithDataVersion(env.DB, user.id, NOW + 2000)
    ).resolves.toMatchObject({ results: [] })
    await expect(
      clearSavedLinks(env.DB, user.id, {
        operationId: "in-flight:non-empty-clear:follow-up",
        now: NOW + 3000,
      })
    ).resolves.toMatchObject({
      success: true,
      replayed: false,
      deletedLinks: 0,
    })
  })

  it("updates the existing link for a repeated URL and keeps one row", async () => {
    const user = await createUser()
    await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "upsert:first",
      url: "https://example.com/same",
      title: "First",
      now: NOW,
    })
    const second = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "upsert:second",
      url: "https://example.com/same",
      title: "Second",
      meta: emptyMetadataJson(),
      now: NOW + 1000,
    })
    const snapshot = await listSavedLinksWithDataVersion(env.DB, user.id, NOW)
    expect(snapshot.results).toHaveLength(1)
    expect(snapshot.results[0]?.title).toBe("Second")
    expect(snapshot.results[0]?.updatedAt).toBe(NOW + 1000)
    expect(second.replayed).toBe(false)
  })

  it("bumps data_version on writes and echoes the current version on replay", async () => {
    const user = await createUser()
    const before = await getDataVersion(env.DB, user.id)
    const first = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "version:create",
      url: "https://example.com/version",
      now: NOW,
    })
    expect(first.dataVersion).toBe(before + 1)
    const replay = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "version:create",
      url: "https://example.com/version",
      now: NOW + 1000,
    })
    expect(replay.dataVersion).toBe(before + 1)
    const updated = await updateSavedLinkMeta(env.DB, user.id, {
      operationId: "version:update",
      id: first.id ?? "",
      meta: metadataJson(),
      now: NOW + 2000,
    })
    expect(updated.dataVersion).toBe(before + 2)
  })

  it("updates once when an updateMeta operation is replayed", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "create:update-target",
      url: "https://example.com/update-target",
      now: NOW,
    })
    const command = {
      operationId: "update:one",
      id: created.id ?? "",
      meta: metadataJson(),
      now: NOW + 1000,
    }
    const first = await updateSavedLinkMeta(env.DB, user.id, command)
    const retry = await updateSavedLinkMeta(env.DB, user.id, command)
    expect(retry.success).toBe(true)
    expect(retry.replayed).toBe(true)
    expect(first.replayed).toBe(false)
  })

  it("releases an operation reservation when a Saved link mutation throws", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "reservation:release-target",
      url: "https://example.com/reservation-release",
      now: NOW,
    })
    const operationId = "reservation:release-after-error"
    const linkId = created.id ?? ""

    await expect(
      updateSavedLinkMeta(env.DB, user.id, {
        operationId,
        id: linkId,
        meta: "{invalid-json",
        now: NOW + 1000,
      })
    ).rejects.toThrow()

    const retry = await updateSavedLinkMeta(env.DB, user.id, {
      operationId,
      id: linkId,
      meta: metadataJson(),
      now: NOW + 2000,
    })
    expect(retry).toMatchObject({ success: true, replayed: false })
  })

  it("keeps extraction state on the Saved link while the queue settles", async () => {
    const user = await createUser()
    const queued = await enqueueSavedLinkExtraction(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "extraction:queue",
      url: "https://source.example/Shows/",
      title: "Shows",
      now: NOW,
    })
    const queuedSnapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW
    )
    expect(queued.id).toBeDefined()
    expect(queuedSnapshot.results[0]?.extractionState).toBe("queued")

    const claim = await claimNextSavedLinkExtraction(env.DB, { now: NOW })
    expect(claim?.id).toBe(queued.id)
    const runningSnapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW
    )
    expect(runningSnapshot.results[0]?.extractionState).toBe("running")

    const settled = await settleSavedLinkExtraction(env.DB, user.id, {
      operationId: "extraction:settle",
      id: queued.id ?? "",
      leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
      state: "complete",
      extractedLinks: [playableLink],
      now: NOW + 1000,
    })
    const completeSnapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 1000
    )
    expect(settled.success).toBe(true)
    expect(completeSnapshot.results[0]?.extractionState).toBe("complete")
    expect(completeSnapshot.results[0]?.title).toBe("Shows")
    expect(completeSnapshot.results[0]?.metaJson).toContain(playableLink.url)
  })

  it("does not strand an extraction when a duplicate save races its claim", async () => {
    const user = await createUser()
    const url = "https://source.example/duplicate-race"
    const queued = await enqueueSavedLinkExtraction(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "extraction:duplicate-race:initial",
      url,
      now: NOW,
    })
    const pause = createD1OwnershipReadPause(env.DB, {
      queryFragment: "FROM links WHERE user_id = ?1 AND url = ?2",
      rowId: user.id,
      label: "Duplicate Saved link extraction",
    })
    const duplicatePromise = enqueueSavedLinkExtraction(
      pause.database,
      user.id,
      {
        meta: emptyMetadataJson(),
        operationId: "extraction:duplicate-race:duplicate",
        url,
        now: NOW + 1000,
      }
    )

    await pause.waitForRead(duplicatePromise)
    const claim = await claimNextSavedLinkExtraction(env.DB, {
      now: NOW + 2000,
    })
    pause.resume()
    const duplicate = await duplicatePromise
    const runningSnapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 2000
    )

    const settled = await settleSavedLinkExtraction(env.DB, user.id, {
      operationId: "extraction:duplicate-race:settle",
      id: queued.id ?? "",
      leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
      state: "failed",
      error: "Unable to load links.",
      now: NOW + 3000,
    })
    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 3000
    )

    expect(duplicate.id).toBe(queued.id)
    expect(claim?.id).toBe(queued.id)
    expect(runningSnapshot.results[0]?.extractionState).toBe("running")
    expect(settled.success).toBe(true)
    expect(snapshot.results[0]?.extractionState).toBe("failed")
  })

  it("retains and refreshes extraction credentials until extraction settles", async () => {
    const user = await createUser()
    const targetUrl = "https://source.example/protected/"
    const queued = await enqueueSavedLinkExtraction(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "extraction:credential:queue",
      url: targetUrl,
      now: NOW,
      extractionCredential: {
        targetUrl,
        record: {
          ciphertext: "sealed-ciphertext",
          nonce: "sealed-nonce",
          algorithm: "AES-256-GCM",
          keyVersion: 1,
        },
        now: NOW,
      },
    })

    const storedCredential = await getSavedLinkExtractionCredential(
      env.DB,
      user.id,
      queued.id ?? ""
    )
    expect(storedCredential).toMatchObject({
      link_id: queued.id,
      target_url: targetUrl,
      ciphertext: "sealed-ciphertext",
    })

    const claim = await claimNextSavedLinkExtraction(env.DB, { now: NOW })
    const duplicate = await enqueueSavedLinkExtraction(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "extraction:credential:duplicate",
      url: targetUrl,
      now: NOW + 500,
      extractionCredential: {
        targetUrl,
        record: {
          ciphertext: "refreshed-ciphertext",
          nonce: "refreshed-nonce",
          algorithm: "AES-256-GCM",
          keyVersion: 1,
        },
        now: NOW + 500,
      },
    })
    expect(duplicate.id).toBe(queued.id)
    await expect(
      getSavedLinkExtractionCredential(env.DB, user.id, queued.id ?? "")
    ).resolves.toMatchObject({
      ciphertext: "refreshed-ciphertext",
      nonce: "refreshed-nonce",
    })

    await settleSavedLinkExtraction(env.DB, user.id, {
      operationId: "extraction:credential:settle",
      id: queued.id ?? "",
      leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
      state: "complete",
      extractedLinks: [playableLink],
      now: NOW + 1000,
    })
    await expect(
      getSavedLinkExtractionCredential(env.DB, user.id, queued.id ?? "")
    ).resolves.toBeNull()
  })

  it("keeps a failed extraction visible without scheduling a retry", async () => {
    const user = await createUser()
    const queued = await enqueueSavedLinkExtraction(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "extraction:failed:queue",
      url: "https://source.example/failed",
      title: "Failed",
      now: NOW,
    })
    const claim = await claimNextSavedLinkExtraction(env.DB, { now: NOW })
    const settled = await settleSavedLinkExtraction(env.DB, user.id, {
      operationId: "extraction:failed:settle",
      id: queued.id ?? "",
      leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
      state: "failed",
      error: "Unable to load links.",
      now: NOW + 1000,
    })

    const failedSnapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 1000
    )
    const retryClaim = await claimNextSavedLinkExtraction(env.DB, {
      now: NOW + 60_000,
    })
    expect(settled.success).toBe(true)
    expect(failedSnapshot.results[0]?.extractionState).toBe("failed")
    expect(failedSnapshot.results[0]?.extractionError).toBe(
      "Unable to load links."
    )
    expect(retryClaim).toBeUndefined()
  })

  it("ignores a late extraction result after a Saved link is deleted", async () => {
    const user = await createUser()
    const queued = await enqueueSavedLinkExtraction(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "extraction:deleted:queue",
      url: "https://source.example/deleted",
      now: NOW,
    })
    const claim = await claimNextSavedLinkExtraction(env.DB, { now: NOW })
    await deleteSavedLinkById(env.DB, user.id, {
      operationId: "extraction:deleted:remove",
      id: queued.id ?? "",
      now: NOW + 1000,
    })

    const warning = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined)
    const settled = await settleSavedLinkExtraction(env.DB, user.id, {
      operationId: "extraction:deleted:settle",
      id: queued.id ?? "",
      leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
      state: "complete",
      extractedLinks: [playableLink],
      now: NOW + 2000,
    })
    const warningCalls = warning.mock.calls
    warning.mockRestore()

    expect(settled.success).toBe(false)
    expect(warningCalls).toContainEqual([
      "saved_link_extraction_settlement_abandoned",
      expect.objectContaining({
        linkId: queued.id,
        operation: "saved_link_extraction_settlement_abandoned",
        reason: "link_missing",
      }),
    ])
    expect(
      (await listSavedLinksWithDataVersion(env.DB, user.id, NOW + 2000)).results
    ).toHaveLength(0)
  })

  it("logs when settlement loses its lease after preflight", async () => {
    const user = await createUser()
    const queued = await enqueueSavedLinkExtraction(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "extraction:settlement-race:queue",
      url: "https://source.example/settlement-race",
      now: NOW,
    })
    const claim = await claimNextSavedLinkExtraction(env.DB, { now: NOW })
    const pause = createD1OwnershipReadPause(env.DB, {
      queryFragment: "FROM links WHERE id = ?1",
      rowId: queued.id ?? "",
      label: "Saved link settlement",
    })
    const warning = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined)
    const settlementPromise = settleSavedLinkExtraction(
      pause.database,
      user.id,
      {
        operationId: "extraction:settlement-race:settle",
        id: queued.id ?? "",
        leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
        state: "complete",
        extractedLinks: [playableLink],
        now: NOW + 2000,
      }
    )

    await pause.waitForRead(settlementPromise)
    const requeued = await requeuePendingSavedLinkExtraction(env.DB, user.id, {
      operationId: "extraction:settlement-race:requeue",
      id: queued.id ?? "",
      leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
      retryAfterSeconds: 30,
      now: NOW + 1000,
    })
    pause.resume()
    const settled = await settlementPromise
    const warningCalls = warning.mock.calls
    warning.mockRestore()

    expect(requeued.success).toBe(true)
    expect(settled.success).toBe(false)
    expect(warningCalls).toContainEqual([
      "saved_link_extraction_settlement_abandoned",
      expect.objectContaining({
        linkId: queued.id,
        observedState: "running",
        reason: "lease_lost_during_settlement",
      }),
    ])
  })

  it("logs abandoned extraction mutations after a lease changes", async () => {
    const user = await createUser()
    const queued = await enqueueSavedLinkExtraction(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "extraction:abandoned-lease:queue",
      url: "https://source.example/abandoned-lease",
      now: NOW,
    })
    const claim = await claimNextSavedLinkExtraction(env.DB, { now: NOW })
    const warning = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined)

    const requeued = await requeuePendingSavedLinkExtraction(env.DB, user.id, {
      operationId: "extraction:abandoned-lease:requeue",
      id: queued.id ?? "",
      leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
      retryAfterSeconds: 30,
      now: NOW + 1000,
    })
    const lateRequeue = await requeuePendingSavedLinkExtraction(
      env.DB,
      user.id,
      {
        operationId: "extraction:abandoned-lease:late-requeue",
        id: queued.id ?? "",
        leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
        retryAfterSeconds: 30,
        now: NOW + 2000,
      }
    )
    const lateSettlement = await settleSavedLinkExtraction(env.DB, user.id, {
      operationId: "extraction:abandoned-lease:settle",
      id: queued.id ?? "",
      leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
      state: "complete",
      extractedLinks: [playableLink],
      now: NOW + 3000,
    })
    const warningCalls = warning.mock.calls
    warning.mockRestore()

    expect(requeued.success).toBe(true)
    expect(lateRequeue.success).toBe(false)
    expect(lateSettlement.success).toBe(false)
    expect(warningCalls).toContainEqual([
      "saved_link_extraction_requeue_abandoned",
      expect.objectContaining({
        linkId: queued.id,
        reason: "lease_no_longer_active",
      }),
    ])
    expect(warningCalls).toContainEqual([
      "saved_link_extraction_settlement_abandoned",
      expect.objectContaining({
        linkId: queued.id,
        reason: "lease_no_longer_active",
      }),
    ])
  })

  it("logs when requeue loses its lease after preflight", async () => {
    const user = await createUser()
    const queued = await enqueueSavedLinkExtraction(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "extraction:requeue-race:queue",
      url: "https://source.example/requeue-race",
      now: NOW,
    })
    const claim = await claimNextSavedLinkExtraction(env.DB, { now: NOW })
    const pause = createD1OwnershipReadPause(env.DB, {
      queryFragment: "FROM storage_ledgers WHERE user_id = ?1",
      rowId: user.id,
      label: "Saved link requeue",
    })
    const warning = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined)
    const requeuePromise = requeuePendingSavedLinkExtraction(
      pause.database,
      user.id,
      {
        operationId: "extraction:requeue-race:requeue",
        id: queued.id ?? "",
        leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
        retryAfterSeconds: 30,
        now: NOW + 2000,
      }
    )

    await pause.waitForRead(requeuePromise)
    const settled = await settleSavedLinkExtraction(env.DB, user.id, {
      operationId: "extraction:requeue-race:settle",
      id: queued.id ?? "",
      leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
      state: "failed",
      error: "Unable to load links.",
      now: NOW + 1000,
    })
    pause.resume()
    const requeued = await requeuePromise
    const warningCalls = warning.mock.calls
    warning.mockRestore()

    expect(settled.success).toBe(true)
    expect(requeued.success).toBe(false)
    expect(warningCalls).toContainEqual([
      "saved_link_extraction_requeue_abandoned",
      expect.objectContaining({
        linkId: queued.id,
        observedState: "failed",
        reason: "lease_lost_during_requeue",
      }),
    ])
  })

  it("logs when a settlement loses link ownership", async () => {
    const owner = await createUser()
    const newOwner = await createUser()
    const queued = await enqueueSavedLinkExtraction(env.DB, owner.id, {
      meta: emptyMetadataJson(),
      operationId: "extraction:ownership:queue",
      url: "https://source.example/ownership",
      now: NOW,
    })
    const claim = await claimNextSavedLinkExtraction(env.DB, { now: NOW })
    await env.DB.prepare("UPDATE links SET user_id = ?2 WHERE id = ?1")
      .bind(queued.id, newOwner.id)
      .run()

    const warning = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined)
    const settled = await settleSavedLinkExtraction(env.DB, owner.id, {
      operationId: "extraction:ownership:settle",
      id: queued.id ?? "",
      leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
      state: "complete",
      extractedLinks: [playableLink],
      now: NOW + 1000,
    })
    const warningCalls = warning.mock.calls
    warning.mockRestore()

    expect(settled.success).toBe(false)
    expect(warningCalls).toContainEqual([
      "saved_link_extraction_settlement_abandoned",
      expect.objectContaining({
        linkId: queued.id,
        reason: "link_not_owned",
      }),
    ])
  })

  it("lists retained links newest first", async () => {
    const user = await createUser()
    for (const index of [1, 2, 3]) {
      await createOrUpdateSavedLink(env.DB, user.id, {
        meta: emptyMetadataJson(),
        operationId: `list:${index}`,
        url: `https://example.com/${index}`,
        now: NOW + index * 1000,
      })
    }
    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 4000
    )
    expect(snapshot.results.map((link) => link.url)).toEqual([
      "https://example.com/3",
      "https://example.com/2",
      "https://example.com/1",
    ])
  })

  it("preserves opened state and mirrors in either commit order", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "semantic:create",
      url: "https://source.example",
      meta: metadataJson(),
      now: NOW,
    })
    const linkId = created.id ?? ""
    await applySavedLinkMetadataOperation(env.DB, user.id, {
      operationId: "semantic:mirrors",
      id: linkId,
      operation: {
        kind: "cacheMirrors",
        lazyItemUrl: "https://lazy.example",
        mirrorsJson: JSON.stringify([playableLink]),
      },
      now: NOW + 1000,
    })
    await applySavedLinkMetadataOperation(env.DB, user.id, {
      operationId: "semantic:opened",
      id: linkId,
      operation: { kind: "markOpened", linkUrl: playableLink.url ?? "" },
      now: NOW + 2000,
    })
    const snapshot = await listSavedLinksWithDataVersion(env.DB, user.id, NOW)
    const metadata = JSON.parse(snapshot.results[0]?.metaJson ?? "")
    expect(metadata.playback.openedUrls).toEqual([playableLink.url])
    expect(metadata.playback.resolvedMirrors["https://lazy.example"]).toEqual([
      playableLink,
    ])
  })

  it("keeps both concurrent markOpened writes instead of dropping one", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "race:create",
      url: "https://source.example/race",
      meta: emptyMetadataJson(),
      now: NOW,
    })
    const linkId = created.id ?? ""
    const results = await Promise.all([
      applySavedLinkMetadataOperation(env.DB, user.id, {
        operationId: "race:opened:one",
        id: linkId,
        operation: {
          kind: "markOpened",
          linkUrl: "https://media.example/one.mp4",
        },
        now: NOW + 1000,
      }),
      applySavedLinkMetadataOperation(env.DB, user.id, {
        operationId: "race:opened:two",
        id: linkId,
        operation: {
          kind: "markOpened",
          linkUrl: "https://media.example/two.mp4",
        },
        now: NOW + 1000,
      }),
    ])
    expect(results.map((result) => result.success)).toEqual([true, true])
    expect(results.map((result) => result.replayed)).toEqual([false, false])
    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 2000
    )
    const metadata: { playback: { openedUrls: Array<string> } } = JSON.parse(
      snapshot.results[0]?.metaJson ?? ""
    )
    expect(
      [...metadata.playback.openedUrls].toSorted((a, b) => a.localeCompare(b))
    ).toEqual([
      "https://media.example/one.mp4",
      "https://media.example/two.mp4",
    ])
    expect(snapshot.dataVersion).toBe(created.dataVersion + 2)
    const [ledger, usage] = await Promise.all([
      getStorageLedger(env.DB, user.id),
      calculateAppOwnedStorageUsage(env.DB, user.id),
    ])
    expect(ledger?.linkBytes).toBe(usage.linkBytes)
  })

  it("recovers a concurrent updateMeta race and lands the last payload", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "meta-race:create",
      url: "https://example.com/meta-race",
      meta: emptyMetadataJson(),
      now: NOW,
    })
    const linkId = created.id ?? ""
    const metadataJsonForLabel = (label: string) =>
      JSON.stringify({
        schemaVersion: 3,
        source: {},
        extraction: { extractedLinks: [{ ...playableLink, label }] },
        playback: { openedUrls: [], resolvedMirrors: {} },
      })
    const results = await Promise.all([
      updateSavedLinkMeta(env.DB, user.id, {
        operationId: "meta-race:first",
        id: linkId,
        meta: metadataJsonForLabel("One"),
        now: NOW + 1000,
      }),
      updateSavedLinkMeta(env.DB, user.id, {
        operationId: "meta-race:second",
        id: linkId,
        meta: metadataJsonForLabel("Two"),
        now: NOW + 1000,
      }),
    ])
    expect(results.map((result) => result.success)).toEqual([true, true])
    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 2000
    )
    const metadata = JSON.parse(snapshot.results[0]?.metaJson ?? "")
    expect(metadata.extraction.extractedLinks[0]?.label).toBe("Two")
    expect(snapshot.dataVersion).toBe(created.dataVersion + 2)
    const replay = await updateSavedLinkMeta(env.DB, user.id, {
      operationId: "meta-race:second",
      id: linkId,
      meta: metadataJsonForLabel("Two"),
      now: NOW + 3000,
    })
    expect(replay.replayed).toBe(true)
  })

  it("does not update a link after its ownership changes", async () => {
    const owner = await createUser()
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "authz:update:create",
      url: "https://example.com/authz-update",
      meta: emptyMetadataJson(),
      now: NOW,
    })
    const linkId = created.id ?? ""
    const pause = createD1OwnershipReadPause(env.DB, {
      queryFragment: "FROM links WHERE id = ?1",
      rowId: linkId,
      label: "Saved link ownership",
    })
    const updatePromise = updateSavedLinkMeta(pause.database, user.id, {
      operationId: "authz:update-attack",
      id: linkId,
      meta: metadataJson(),
      now: NOW + 1000,
    })

    await pause.waitForRead(updatePromise)
    await env.DB.prepare("UPDATE links SET user_id = ?2 WHERE id = ?1")
      .bind(linkId, owner.id)
      .run()
    pause.resume()

    await expect(updatePromise).rejects.toThrow(
      "Link not found or no longer available"
    )
    const row = await env.DB.prepare(
      "SELECT user_id, meta_json FROM links WHERE id = ?1"
    )
      .bind(linkId)
      .first<{ user_id: string; meta_json: string }>()
    expect(row).toEqual({ user_id: owner.id, meta_json: emptyMetadataJson() })
  })

  it("does not apply a metadata operation after ownership changes", async () => {
    const owner = await createUser()
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "authz:operation:create",
      url: "https://example.com/authz-operation",
      meta: emptyMetadataJson(),
      now: NOW,
    })
    const linkId = created.id ?? ""
    const pause = createD1OwnershipReadPause(env.DB, {
      queryFragment: "FROM links WHERE id = ?1",
      rowId: linkId,
      label: "Saved link ownership",
    })
    const operationPromise = applySavedLinkMetadataOperation(
      pause.database,
      user.id,
      {
        operationId: "authz:operation:attack",
        id: linkId,
        operation: { kind: "markOpened", linkUrl: playableLink.url ?? "" },
        now: NOW + 1000,
      }
    )

    await pause.waitForRead(operationPromise)
    await env.DB.prepare("UPDATE links SET user_id = ?2 WHERE id = ?1")
      .bind(linkId, owner.id)
      .run()
    pause.resume()

    await expect(operationPromise).rejects.toThrow(
      "Link not found or no longer available"
    )
    const row = await env.DB.prepare(
      "SELECT user_id, meta_json FROM links WHERE id = ?1"
    )
      .bind(linkId)
      .first<{ user_id: string; meta_json: string }>()
    expect(row).toEqual({ user_id: owner.id, meta_json: emptyMetadataJson() })
  })

  it("does not delete a link after its ownership changes", async () => {
    const owner = await createUser()
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "authz:delete:create",
      url: "https://example.com/authz-delete",
      meta: emptyMetadataJson(),
      now: NOW,
    })
    const linkId = created.id ?? ""
    const pause = createD1OwnershipReadPause(env.DB, {
      queryFragment: "FROM links WHERE id = ?1",
      rowId: linkId,
      label: "Saved link ownership",
    })
    const deletePromise = deleteSavedLinkById(pause.database, user.id, {
      operationId: "authz:delete:attack",
      id: linkId,
      now: NOW + 1000,
    })

    await pause.waitForRead(deletePromise)
    await env.DB.prepare("UPDATE links SET user_id = ?2 WHERE id = ?1")
      .bind(linkId, owner.id)
      .run()
    pause.resume()

    await expect(deletePromise).rejects.toThrow(
      "Link not found or no longer available"
    )
    const row = await env.DB.prepare(
      "SELECT user_id, meta_json FROM links WHERE id = ?1"
    )
      .bind(linkId)
      .first<{ user_id: string; meta_json: string }>()
    expect(row).toEqual({ user_id: owner.id, meta_json: emptyMetadataJson() })
  })

  it("does not double-decrement storage for concurrent deletes", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "delete-race:create",
      url: "https://example.com/delete-race",
      meta: emptyMetadataJson(),
      now: NOW,
    })
    const linkId = created.id ?? ""
    const pause = createD1OwnershipReadPause(env.DB, {
      queryFragment: "FROM links WHERE id = ?1",
      rowId: linkId,
      label: "Saved link ownership",
    })
    const staleDelete = deleteSavedLinkById(pause.database, user.id, {
      operationId: "delete-race:stale",
      id: linkId,
      now: NOW + 1000,
    })

    await pause.waitForRead(staleDelete)
    const winner = await deleteSavedLinkById(env.DB, user.id, {
      operationId: "delete-race:winner",
      id: linkId,
      now: NOW + 1000,
    })
    pause.resume()

    await expect(staleDelete).rejects.toThrow(
      "Link not found or no longer available"
    )
    expect(winner.success).toBe(true)
    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 2000
    )
    expect(snapshot.results).toHaveLength(0)
    expect(snapshot.dataVersion).toBe(created.dataVersion + 1)
    const [ledger, inventory] = await Promise.all([
      getStorageLedger(env.DB, user.id),
      calculateAppOwnedStorageUsage(env.DB, user.id),
    ])
    expect(ledger).toMatchObject(inventory)
  })

  it("does not double-decrement storage when retention races a direct delete", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "retention-race:create",
      url: "https://example.com/retention-race",
      meta: emptyMetadataJson(),
      now: NOW,
    })
    const linkId = created.id ?? ""
    const pause = createD1OwnershipReadPause(env.DB, {
      queryFragment: "FROM links WHERE user_id = ?1 AND created_at < ?2",
      rowId: user.id,
      label: "Retention sweep",
      readMethod: "all",
    })
    const retentionPromise = deleteExpiredLinksForUser({
      database: pause.database,
      userId: user.id,
      retentionDays: 7,
      now: NOW + 8 * DAY_MS,
    })

    await pause.waitForRead(retentionPromise)
    const direct = await deleteSavedLinkById(env.DB, user.id, {
      operationId: "retention-race:direct",
      id: linkId,
      now: NOW + 8 * DAY_MS,
    })
    pause.resume()
    await retentionPromise

    expect(direct.success).toBe(true)
    expect(
      (await listSavedLinksWithDataVersion(env.DB, user.id, NOW)).results
    ).toHaveLength(0)
    await expectLedgerMatchesInventory(user.id)
  })

  it("does not double-decrement storage when scheduled retention races a direct delete", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "scheduled-retention-race:create",
      url: "https://example.com/scheduled-retention-race",
      meta: emptyMetadataJson(),
      now: NOW,
    })
    const pause = createD1OwnershipReadPause(env.DB, {
      queryFragment: "FROM storage_ledgers WHERE user_id = ?1",
      rowId: user.id,
      label: "Scheduled retention",
    })
    const sweepPromise = sweepExpiredLinks(pause.database, NOW + 31 * DAY_MS)

    await pause.waitForRead(sweepPromise)
    const direct = await deleteSavedLinkById(env.DB, user.id, {
      operationId: "scheduled-retention-race:direct",
      id: created.id ?? "",
      now: NOW + 31 * DAY_MS,
    })
    pause.resume()
    const sweep = await sweepPromise

    expect(direct.success).toBe(true)
    expect(sweep.deletedLinks).toBeGreaterThanOrEqual(1)
    expect(
      (await listSavedLinksWithDataVersion(env.DB, user.id, NOW)).results
    ).toHaveLength(0)
    await expectLedgerMatchesInventory(user.id)
  })

  it("cascades extraction credentials with retained link deletion", async () => {
    const user = await createUser()
    const targetUrl = "https://source.example/retention-protected/"
    const queued = await enqueueSavedLinkExtraction(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "retention:credential:queue",
      url: targetUrl,
      now: NOW,
      extractionCredential: {
        targetUrl,
        record: {
          ciphertext: "retention-ciphertext",
          nonce: "retention-nonce",
          algorithm: "AES-256-GCM",
          keyVersion: 1,
        },
        now: NOW,
      },
    })
    const beforeVersion = await getDataVersion(env.DB, user.id)

    const deleted = await deleteExpiredLinksForUser({
      database: env.DB,
      userId: user.id,
      retentionDays: 7,
      now: NOW + 8 * DAY_MS,
    })

    expect(deleted.deletedCount).toBe(1)
    expect(deleted.dataVersion).toBe(beforeVersion + 1)
    await expect(
      getSavedLinkExtractionCredential(env.DB, user.id, queued.id ?? "")
    ).resolves.toBeNull()
  })

  it("does not resurrect a removed child and rejects stale replacement", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "remove:create",
      url: "https://source.example",
      meta: metadataJson(),
      now: NOW,
    })
    const linkId = created.id ?? ""
    await applySavedLinkMetadataOperation(env.DB, user.id, {
      operationId: "remove:child",
      id: linkId,
      operation: {
        kind: "removeExtractedLink",
        linkKey: playableLink.nodeKey,
        linkUrl: playableLink.url ?? "",
      },
      now: NOW + 1000,
    })
    await applySavedLinkMetadataOperation(env.DB, user.id, {
      operationId: "remove:opened",
      id: linkId,
      operation: { kind: "markOpened", linkUrl: playableLink.url ?? "" },
      now: NOW + 2000,
    })
    await expect(
      applySavedLinkMetadataOperation(env.DB, user.id, {
        operationId: "replace:stale",
        id: linkId,
        operation: {
          kind: "replaceExtraction",
          expectedExtractionJson: JSON.stringify([playableLink]),
          extractedLinksJson: JSON.stringify([playableLink]),
        },
        now: NOW + 3000,
      })
    ).rejects.toThrow("extraction changed")
    const snapshot = await listSavedLinksWithDataVersion(env.DB, user.id, NOW)
    const metadata = JSON.parse(snapshot.results[0]?.metaJson ?? "")
    expect(metadata.extraction.extractedLinks).toEqual([])
  })

  it("clears cached mirrors when replacing source extraction", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "refresh:create",
      url: "https://source.example",
      meta: metadataJson(),
      now: NOW,
    })
    const linkId = created.id ?? ""
    await applySavedLinkMetadataOperation(env.DB, user.id, {
      operationId: "refresh:mirrors",
      id: linkId,
      operation: {
        kind: "cacheMirrors",
        lazyItemUrl: "https://lazy.example",
        mirrorsJson: JSON.stringify([{ ...playableLink, size: "1 GB" }]),
      },
      now: NOW + 1000,
    })
    await applySavedLinkMetadataOperation(env.DB, user.id, {
      operationId: "refresh:replace",
      id: linkId,
      operation: {
        kind: "replaceExtraction",
        expectedExtractionJson: JSON.stringify([playableLink]),
        extractedLinksJson: JSON.stringify([playableLink]),
      },
      now: NOW + 2000,
    })
    const snapshot = await listSavedLinksWithDataVersion(env.DB, user.id, NOW)
    const metadata = JSON.parse(snapshot.results[0]?.metaJson ?? "")
    expect(metadata.playback.resolvedMirrors).toEqual({})
  })

  it("persists a finalized selection and keeps it across later replacements", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "selection:create",
      url: "https://source.example",
      meta: metadataJson(),
      now: NOW,
    })
    const linkId = created.id ?? ""
    await applySavedLinkMetadataOperation(env.DB, user.id, {
      operationId: "selection:finalize",
      id: linkId,
      operation: {
        kind: "replaceExtraction",
        expectedExtractionJson: JSON.stringify([playableLink]),
        extractedLinksJson: JSON.stringify([playableLink]),
        selectionFinalized: true,
      },
      now: NOW + 1000,
    })
    await applySavedLinkMetadataOperation(env.DB, user.id, {
      operationId: "selection:refresh",
      id: linkId,
      operation: {
        kind: "replaceExtraction",
        expectedExtractionJson: JSON.stringify([playableLink]),
        extractedLinksJson: JSON.stringify([playableLink]),
      },
      now: NOW + 2000,
    })
    const snapshot = await listSavedLinksWithDataVersion(env.DB, user.id, NOW)
    const metadata = JSON.parse(snapshot.results[0]?.metaJson ?? "")
    expect(metadata.extraction.selectionFinalized).toBe(true)
  })

  it("refuses to delete another user's link", async () => {
    const owner = await createUser()
    const attacker = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, owner.id, {
      meta: emptyMetadataJson(),
      operationId: "authz:create",
      url: "https://example.com/authz",
      now: NOW,
    })
    await expect(
      deleteSavedLinkById(env.DB, attacker.id, {
        operationId: "authz:delete-attack",
        id: created.id ?? "",
        now: NOW,
      })
    ).rejects.toThrow("Link not found or no longer available")
    const snapshot = await listSavedLinksWithDataVersion(env.DB, owner.id, NOW)
    expect(snapshot.results).toHaveLength(1)
  })

  it("clears all links for a user", async () => {
    const user = await createUser()
    for (const index of [1, 2]) {
      await createOrUpdateSavedLink(env.DB, user.id, {
        meta: emptyMetadataJson(),
        operationId: `clear:${index}`,
        url: `https://example.com/clear-${index}`,
        now: NOW,
      })
    }
    const operationId = "clear:all"
    const outcome = await clearSavedLinks(env.DB, user.id, {
      operationId,
      now: NOW,
    })
    const replay = await clearSavedLinks(env.DB, user.id, {
      operationId,
      now: NOW + 1000,
    })
    expect(outcome.deletedLinks).toBe(2)
    expect(replay).toMatchObject({
      success: true,
      replayed: true,
      deletedLinks: 0,
    })
    const snapshot = await listSavedLinksWithDataVersion(env.DB, user.id, NOW)
    expect(snapshot.results).toHaveLength(0)

    const emptyOperationId = "clear:empty"
    const empty = await clearSavedLinks(env.DB, user.id, {
      operationId: emptyOperationId,
      now: NOW + 2000,
    })
    const emptyReplay = await clearSavedLinks(env.DB, user.id, {
      operationId: emptyOperationId,
      now: NOW + 3000,
    })
    expect(empty.deletedLinks).toBe(0)
    expect(emptyReplay).toMatchObject({
      success: true,
      replayed: true,
      deletedLinks: 0,
    })
  })

  it("requeues a pending extraction with a delayed retry slot", async () => {
    const user = await createUser()
    const queued = await enqueueSavedLinkExtraction(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "pending:enqueue",
      url: "https://source.example/pending",
      now: NOW,
    })
    const claim = await claimNextSavedLinkExtraction(env.DB, { now: NOW })
    expect(claim?.id).toBe(queued.id)

    const requeued = await requeuePendingSavedLinkExtraction(env.DB, user.id, {
      operationId: "pending:requeue",
      id: queued.id ?? "",
      leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
      retryAfterSeconds: 30,
      now: NOW + 1000,
    })
    expect(requeued.success).toBe(true)

    const tooEarly = await claimNextSavedLinkExtraction(env.DB, {
      now: NOW + 1000,
    })
    expect(tooEarly?.id).toBeUndefined()
    const later = await claimNextSavedLinkExtraction(env.DB, {
      now: NOW + 31_000,
    })
    expect(later?.id).toBe(queued.id)
    expect(later?.extractionAttempts).toBe(2)

    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 31_000
    )
    expect(snapshot.results[0]?.extractionState).toBe("running")
  })

  it("deletes many owned links in one call and keeps the ledger in step", async () => {
    const user = await createUser()
    const first = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "bulk-delete:create:a",
      url: "https://example.com/bulk-delete-a",
      now: NOW,
    })
    const second = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "bulk-delete:create:b",
      url: "https://example.com/bulk-delete-b",
      now: NOW,
    })
    const third = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "bulk-delete:create:c",
      url: "https://example.com/bulk-delete-c",
      now: NOW,
    })

    const outcome = await deleteSavedLinksByIds(env.DB, user.id, {
      operationId: "bulk-delete:remove",
      ids: [first.id ?? "", second.id ?? "", first.id ?? "", "missing-link-id"],
      now: NOW + 1000,
    })

    expect(outcome).toMatchObject({
      success: true,
      replayed: false,
      deletedLinks: 2,
    })
    const snapshot = await listSavedLinksWithDataVersion(env.DB, user.id, NOW)
    expect(snapshot.results.map((link) => link.id)).toEqual([third.id])
    expect(snapshot.dataVersion).toBe(outcome.dataVersion)
    const ledger = await getStorageLedger(env.DB, user.id)
    expect(ledger?.savedLinkCount).toBe(1)
    await expectLedgerMatchesInventory(user.id)
  })

  it("ignores ids that belong to another user", async () => {
    const owner = await createUser()
    const attacker = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, owner.id, {
      meta: emptyMetadataJson(),
      operationId: "bulk-authz:create",
      url: "https://example.com/bulk-authz",
      now: NOW,
    })

    const outcome = await deleteSavedLinksByIds(env.DB, attacker.id, {
      operationId: "bulk-authz:delete-attack",
      ids: [created.id ?? ""],
      now: NOW,
    })

    expect(outcome).toMatchObject({
      success: true,
      replayed: false,
      deletedLinks: 0,
    })
    const snapshot = await listSavedLinksWithDataVersion(env.DB, owner.id, NOW)
    expect(snapshot.results).toHaveLength(1)
  })

  it("replays a bulk delete without deleting links added after the first call", async () => {
    const user = await createUser()
    const first = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "bulk-replay:create:first",
      url: "https://example.com/bulk-replay-first",
      now: NOW,
    })
    const second = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "bulk-replay:create:second",
      url: "https://example.com/bulk-replay-second",
      now: NOW,
    })
    const command = {
      operationId: "bulk-replay:remove",
      ids: [first.id ?? ""],
      now: NOW + 1000,
    }
    const original = await deleteSavedLinksByIds(env.DB, user.id, command)
    const added = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "bulk-replay:create:added",
      url: "https://example.com/bulk-replay-added",
      now: NOW + 2000,
    })

    const replay = await deleteSavedLinksByIds(env.DB, user.id, {
      ...command,
      ids: [second.id ?? "", added.id ?? ""],
      now: NOW + 3000,
    })

    expect(original).toMatchObject({ replayed: false, deletedLinks: 1 })
    expect(replay).toMatchObject({
      success: true,
      replayed: true,
      deletedLinks: 0,
    })
    const snapshot = await listSavedLinksWithDataVersion(env.DB, user.id, NOW)
    expect(
      snapshot.results
        .map((link) => link.id)
        .toSorted((a, b) => a.localeCompare(b))
    ).toEqual(
      [second.id, added.id].toSorted((a, b) => (a ?? "").localeCompare(b ?? ""))
    )
  })

  it("replays an empty bulk delete without acting on ids from the retry", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "bulk-empty-replay:create",
      url: "https://example.com/bulk-empty-replay",
      now: NOW,
    })
    const before = await getDataVersion(env.DB, user.id)
    const command = {
      operationId: "bulk-empty-replay:remove",
      ids: ["missing-link-id"],
      now: NOW + 1000,
    }

    const original = await deleteSavedLinksByIds(env.DB, user.id, command)
    const replay = await deleteSavedLinksByIds(env.DB, user.id, {
      ...command,
      ids: [created.id ?? ""],
      now: NOW + 2000,
    })

    expect(original).toMatchObject({
      success: true,
      replayed: false,
      deletedLinks: 0,
      dataVersion: before,
    })
    expect(replay).toMatchObject({
      success: true,
      replayed: true,
      deletedLinks: 0,
      dataVersion: before,
    })
    const snapshot = await listSavedLinksWithDataVersion(env.DB, user.id, NOW)
    expect(snapshot.results.map((link) => link.id)).toEqual([created.id])
    expect(await getDataVersion(env.DB, user.id)).toBe(before)
  })

  it("does not bump data_version when a bulk deletion matches no links", async () => {
    const user = await createUser()
    const before = await getDataVersion(env.DB, user.id)

    const outcome = await deleteSavedLinksByIds(env.DB, user.id, {
      operationId: "bulk-missing:remove",
      ids: ["missing-link-id"],
      now: NOW,
    })

    expect(outcome).toMatchObject({
      success: true,
      replayed: false,
      deletedLinks: 0,
      dataVersion: before,
    })
    expect(await getDataVersion(env.DB, user.id)).toBe(before)
  })

  it("does not bump data_version when bulk deletion matches an already-deleted link", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "bulk-already-deleted:create",
      url: "https://example.com/bulk-already-deleted",
      now: NOW,
    })
    await deleteSavedLinksByIds(env.DB, user.id, {
      operationId: "bulk-already-deleted:first-remove",
      ids: [created.id ?? ""],
      now: NOW + 1000,
    })
    const before = await getDataVersion(env.DB, user.id)

    const outcome = await deleteSavedLinksByIds(env.DB, user.id, {
      operationId: "bulk-already-deleted:retry",
      ids: [created.id ?? ""],
      now: NOW + 2000,
    })

    expect(outcome).toMatchObject({
      success: true,
      replayed: false,
      deletedLinks: 0,
      dataVersion: before,
    })
    expect(await getDataVersion(env.DB, user.id)).toBe(before)
  })

  it("replays a delete instead of reporting a missing link when a retry lands", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "delete-replay:create",
      url: "https://example.com/delete-replay",
      now: NOW,
    })
    const command = {
      operationId: "delete-replay:remove",
      id: created.id ?? "",
      now: NOW + 1000,
    }
    const first = await deleteSavedLinkById(env.DB, user.id, command)
    const retry = await deleteSavedLinkById(env.DB, user.id, command)
    expect(first.replayed).toBe(false)
    expect(retry.success).toBe(true)
    expect(retry.replayed).toBe(true)
    const snapshot = await listSavedLinksWithDataVersion(env.DB, user.id, NOW)
    expect(snapshot.results).toHaveLength(0)
  })

  it("evicts the oldest link beyond the retention count", async () => {
    const user = await createUser()
    const seedPrefix = await seedLinksAtCapacity(user.id)
    await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "lru:newest",
      url: "https://example.com/lru-newest",
      now: NOW + (LINKS_MAX_COUNT + 1) * 1000,
    })
    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + (LINKS_MAX_COUNT + 2) * 1000
    )
    expect(snapshot.results).toHaveLength(LINKS_MAX_COUNT)
    expect(snapshot.results[0]?.url).toBe("https://example.com/lru-newest")
    expect(
      snapshot.results.find(
        (link) => link.url === `https://example.com/${seedPrefix}-0`
      )
    ).toBeUndefined()
    expect(
      snapshot.results.find(
        (link) => link.url === `https://example.com/${seedPrefix}-1`
      )
    ).toBeDefined()
  })

  it("does not double-decrement storage when eviction races a direct delete", async () => {
    const user = await createUser()
    const seedPrefix = await seedLinksAtCapacity(user.id)
    const pause = createD1OwnershipReadPause(env.DB, {
      queryFragment:
        "FROM links WHERE user_id = ?1 ORDER BY created_at ASC LIMIT 1",
      rowId: user.id,
      label: "Saved link eviction",
    })
    const createPromise = createOrUpdateSavedLink(pause.database, user.id, {
      operationId: "eviction-race:create",
      meta: emptyMetadataJson(),
      url: "https://example.com/eviction-race",
      now: NOW + (LINKS_MAX_COUNT + 1) * 1000,
    })

    await pause.waitForRead(createPromise)
    const direct = await deleteSavedLinkById(env.DB, user.id, {
      operationId: "eviction-race:direct",
      id: `${seedPrefix}-0`,
      now: NOW + (LINKS_MAX_COUNT + 2) * 1000,
    })
    pause.resume()
    const created = await createPromise

    expect(direct.success).toBe(true)
    expect(created.id).toBeTruthy()
    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + (LINKS_MAX_COUNT + 3) * 1000
    )
    expect(snapshot.results).toHaveLength(LINKS_MAX_COUNT)
    expect(
      snapshot.results.find(
        (link) => link.url === "https://example.com/eviction-race"
      )
    ).toBeDefined()
    await expectLedgerMatchesInventory(user.id)
  })

  it("backfills expires_at on retention change and sweeps expired links", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "retention:create",
      url: "https://example.com/retention",
      now: NOW,
    })
    const before = await env.DB.prepare(
      "SELECT expires_at FROM links WHERE id = ?1"
    )
      .bind(created.id ?? "")
      .first<{ expires_at: number }>()
    expect(before?.expires_at).toBe(NOW + 30 * DAY_MS)
    await updateUserStorageRetentionDays(env.DB, user.id, {
      days: 7,
      now: NOW,
    })
    const after = await env.DB.prepare(
      "SELECT expires_at FROM links WHERE id = ?1"
    )
      .bind(created.id ?? "")
      .first<{ expires_at: number }>()
    expect(after?.expires_at).toBe(NOW + 7 * DAY_MS)

    await expect(
      updateUserStorageRetentionDays(env.DB, user.id, {
        days: 10,
        now: NOW,
      })
    ).rejects.toThrow("Choose an available auto-delete period")

    const deletedForUser = await deleteExpiredLinksForUser({
      database: env.DB,
      userId: user.id,
      retentionDays: 7,
      now: NOW + 8 * DAY_MS,
    })
    expect(deletedForUser.deletedCount).toBe(1)
    expect(deletedForUser.dataVersion).toBeGreaterThan(0)
    let snapshot = await listSavedLinksWithDataVersion(env.DB, user.id, NOW)
    expect(snapshot.results).toHaveLength(0)

    const secondUser = await createUser()
    await createOrUpdateSavedLink(env.DB, secondUser.id, {
      meta: emptyMetadataJson(),
      operationId: "retention:sweep-target",
      url: "https://example.com/sweep",
      now: NOW,
    })
    const sweep = await sweepExpiredLinks(env.DB, NOW + 31 * DAY_MS)
    expect(sweep.deletedLinks).toBeGreaterThanOrEqual(1)
    snapshot = await listSavedLinksWithDataVersion(env.DB, secondUser.id, NOW)
    expect(snapshot.results).toHaveLength(0)
    const ledger = await env.DB.prepare(
      "SELECT saved_link_count FROM storage_ledgers WHERE user_id = ?1"
    )
      .bind(secondUser.id)
      .first<{ saved_link_count: number }>()
    expect(ledger?.saved_link_count).toBe(0)
  })

  it("versions and pushes only retention sweep batches that delete links", async () => {
    const user = await createUser()
    const recorder = createDataChangedRecorder()
    const initialVersion = await getDataVersion(env.DB, user.id)
    const emptySweep = await sweepExpiredLinks(
      env.DB,
      NOW + 31 * DAY_MS,
      recorder.realtime
    )
    expect(emptySweep.deletedLinks).toBe(0)
    expect(await getDataVersion(env.DB, user.id)).toBe(initialVersion)
    expect(recorder.deliveries).toEqual([])

    await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "retention:push-target",
      url: "https://example.com/retention-push",
      now: NOW,
    })
    const secondUser = await createUser()
    await createOrUpdateSavedLink(env.DB, secondUser.id, {
      meta: emptyMetadataJson(),
      operationId: "retention:push-target-second-user",
      url: "https://example.com/retention-push-second-user",
      now: NOW,
    })
    const beforeSweep = await getDataVersion(env.DB, user.id)
    const secondUserBeforeSweep = await getDataVersion(env.DB, secondUser.id)
    const sweep = await sweepExpiredLinks(
      env.DB,
      NOW + 31 * DAY_MS,
      recorder.realtime
    )

    expect(sweep.deletedLinks).toBe(2)
    expect(await getDataVersion(env.DB, user.id)).toBe(beforeSweep + 1)
    expect(await getDataVersion(env.DB, secondUser.id)).toBe(
      secondUserBeforeSweep + 1
    )
    expect(recorder.deliveries).toHaveLength(2)
    expect(recorder.deliveries).toEqual(
      expect.arrayContaining([
        { userId: user.id, version: beforeSweep + 1 },
        { userId: secondUser.id, version: secondUserBeforeSweep + 1 },
      ])
    )
  })

  it("sweeps expired command operations by TTL", async () => {
    const user = await createUser()
    await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "ttl:one",
      url: "https://example.com/ttl",
      now: NOW,
    })
    const deletedNone = await cleanupSavedLinkCommandOperations(
      env.DB,
      NOW + 1000
    )
    expect(deletedNone.deleted).toBe(0)
    const deleted = await cleanupSavedLinkCommandOperations(
      env.DB,
      NOW + DAY_MS + 1000
    )
    expect(deleted.deleted).toBeGreaterThanOrEqual(1)
    const remaining = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM link_command_operations WHERE user_id = ?1"
    )
      .bind(user.id)
      .first<{ count: number }>()
    expect(remaining?.count).toBe(0)
  })

  it("drops expired mirrors when caching resolved mirrors", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      operationId: "expiry:create",
      url: "https://source.example",
      meta: metadataJson(),
      now: NOW,
    })
    const linkId = created.id ?? ""
    const expiredMirror = {
      ...playableLink,
      url: "https://mirror.example/expired.mp4",
      expiry: NOW + 1000,
    }
    const freshMirror = {
      ...playableLink,
      url: "https://mirror.example/fresh.mp4",
      expiry: NOW + DAY_MS,
    }
    await applySavedLinkMetadataOperation(env.DB, user.id, {
      operationId: "expiry:cache",
      id: linkId,
      operation: {
        kind: "cacheMirrors",
        lazyItemUrl: "https://lazy.example",
        mirrorsJson: JSON.stringify([expiredMirror, freshMirror]),
      },
      now: NOW + 2000,
    })
    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 2000
    )
    const metadata = JSON.parse(snapshot.results[0]?.metaJson ?? "")
    expect(metadata.playback.resolvedMirrors["https://lazy.example"]).toEqual([
      freshMirror,
    ])

    await applySavedLinkMetadataOperation(env.DB, user.id, {
      operationId: "expiry:stale",
      id: linkId,
      operation: {
        kind: "cacheMirrors",
        lazyItemUrl: "https://other.example",
        mirrorsJson: JSON.stringify([
          { ...freshMirror, expiry: NOW + 2 * DAY_MS },
        ]),
      },
      now: NOW + DAY_MS + 3000,
    })
    const prunedSnapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + DAY_MS + 3000
    )
    const prunedMetadata = JSON.parse(prunedSnapshot.results[0]?.metaJson ?? "")
    expect(
      prunedMetadata.playback.resolvedMirrors["https://lazy.example"]
    ).toBeUndefined()
    expect(
      prunedMetadata.playback.resolvedMirrors["https://other.example"]
    ).toEqual([{ ...freshMirror, expiry: NOW + 2 * DAY_MS }])
  })

  it("records the communication log across extraction outcomes", async () => {
    const user = await createUser()
    const queued = await enqueueSavedLinkExtraction(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "log:enqueue",
      url: "https://source.example/logged",
      now: NOW,
    })
    const claim = await claimNextSavedLinkExtraction(env.DB, { now: NOW })
    const settled = await settleSavedLinkExtraction(env.DB, user.id, {
      operationId: "log:settle",
      id: queued.id ?? "",
      leaseExpiresAt: claim?.leaseExpiresAt ?? 0,
      state: "failed",
      error: "Unable to load links.",
      debugLogEntry: {
        at: NOW + 1000,
        pluginServerId: "lynvo-plugin-server",
        pluginId: "direct-media",
        outcome: "failed",
        requestId: "background-link-extraction:claim-1:1",
        errorCode: "TEMPORARY_FAILURE",
        attempt: 1,
        durationMs: 250,
        detail: "TEMPORARY_FAILURE",
      },
      now: NOW + 1000,
    })
    expect(settled.success).toBe(true)
    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 1000
    )
    const metadata = JSON.parse(snapshot.results[0]?.metaJson ?? "")
    expect(metadata.debugLog).toEqual([
      {
        at: NOW + 1000,
        pluginServerId: "lynvo-plugin-server",
        pluginId: "direct-media",
        outcome: "failed",
        requestId: "background-link-extraction:claim-1:1",
        errorCode: "TEMPORARY_FAILURE",
        attempt: 1,
        durationMs: 250,
        detail: "TEMPORARY_FAILURE",
      },
    ])

    const appended = await applySavedLinkMetadataOperation(env.DB, user.id, {
      operationId: "log:manual-retry",
      id: queued.id ?? "",
      operation: {
        kind: "appendDebugLog",
        debugLogEntryJson: JSON.stringify({
          at: NOW + 2000,
          pluginServerId: "lynvo-plugin-server",
          pluginId: "direct-media",
          outcome: "complete",
          attempt: 2,
          nodeCount: 1,
        }),
      },
      now: NOW + 2000,
    })
    expect(appended.success).toBe(true)
    const appendedSnapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 2000
    )
    expect(
      JSON.parse(appendedSnapshot.results[0]?.metaJson ?? "").debugLog
    ).toHaveLength(2)
  })

  it("surfaces specific extraction failures and signed-link expiry hints", () => {
    expect(
      getSavedLinkQueueError({
        message: "UNSUPPORTED_URL",
        detail: "An upstream response that must stay diagnostic.",
        url: "https://source.example/video",
        status: 400,
      })
    ).toBe("The URL does not point at playable media.")
    expect(
      getSavedLinkQueueError({
        message: "AUTH_REQUIRED",
        detail: "The URL does not point at playable media.",
        url: "https://source.example/video?token=source-page-token",
        status: 403,
      })
    ).toBe("Set up this source to load the link.")
    expect(
      getSavedLinkQueueError({
        message: "UNSUPPORTED_URL",
        detail: "The URL does not point at playable media.",
        url: "https://cdn.example/video.mp4?X-Amz-Signature=token",
        status: 400,
      })
    ).toBe("This link may have expired. Save it again from the source.")
  })

  it("reads items and data_version atomically", async () => {
    const user = await createUser()
    const created = await createOrUpdateSavedLink(env.DB, user.id, {
      meta: emptyMetadataJson(),
      operationId: "atomic:create",
      url: "https://example.com/atomic",
      now: NOW,
    })
    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 1000
    )
    expect(snapshot.results).toHaveLength(1)
    expect(snapshot.results[0]?.id).toBe(created.id)
    expect(snapshot.dataVersion).toBe(created.dataVersion)
  })

  it("does not bump data_version when a guarded write loses its race", async () => {
    const user = await createUser()
    const before = await getDataVersion(env.DB, user.id)
    const { changed, dataVersion } = await executeOwnedWrite({
      database: env.DB,
      userId: user.id,
      statements: [
        env.DB.prepare(
          "UPDATE links SET title = 'lost' WHERE id = 'missing-link'"
        ),
      ],
      guard: {
        conditionSql: "SELECT 1 FROM links WHERE id = 'missing-link'",
        conditionBindings: [],
      },
    })
    expect(changed).toBe(false)
    expect(dataVersion).toBe(before)
  })

  it("names a saved untitled folder on the server and numbers it against the Library", async () => {
    const user = await createUser()
    const folderMetadata = (label: string) =>
      JSON.stringify({
        schemaVersion: 3,
        source: {},
        extraction: {
          extractedLinks: [
            {
              nodeKey: `file:${label}`,
              url: `https://media.example/${encodeURIComponent(label)}`,
              label,
              type: "file",
              mediaNodeKind: "playable",
            },
          ],
        },
        playback: { openedUrls: [], resolvedMirrors: {} },
      })
    const saveFolder = (label: string, now: number) =>
      createOrUpdateSavedLink(env.DB, user.id, {
        operationId: `untitled-folder:${label}:${now}`,
        url: `https://index.example/fallback?id=${label}-${now}`,
        title: "fallback",
        meta: folderMetadata(label),
        now,
      })
    const firstFolder = await saveFolder("cover.jpg", NOW)
    const secondFolder = await saveFolder("cover.jpg", NOW + 1000)
    const episodeFolder = await saveFolder(
      "Agent.Kim.Reactivated.S01E01.1080p.WEB-DL.mkv",
      NOW + 2000
    )

    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      NOW + 3000
    )
    const titlesById = new Map(
      snapshot.results.map((link) => [link.id, link.title])
    )
    expect(titlesById.get(firstFolder.id ?? "")).toBe("Folder")
    expect(titlesById.get(secondFolder.id ?? "")).toBe("Folder (2)")
    expect(titlesById.get(episodeFolder.id ?? "")).toBe(
      "Agent Kim Reactivated S01"
    )
  })
})
