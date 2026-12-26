import { env } from "cloudflare:workers"
import { Effect, Layer, ManagedRuntime } from "effect"
import { describe, expect, it, vi } from "vitest"

import type { ExtractedLink } from "../../app/features/links/types"
import { ExtractionError } from "../../app/lib/effect/errors"
import { testBindings } from "../support/bindings"
const runtimeModule = await import("../../app/lib/effect/runtime")
import { ExtractionService } from "../../app/lib/effect/services/extraction-service"
import type { ExtractionServiceContract } from "../../app/lib/effect/services/extraction-types"
import {
  EMPTY_LINK_METADATA_JSON,
  LINK_EXTRACTION_MAX_ATTEMPTS,
  LINK_EXTRACTION_MAX_TRANSIENT_ATTEMPTS,
  LINK_EXTRACTION_TRANSIENT_RETRY_SECONDS,
} from "../../workers/constants"
import { enqueueSavedLinkExtraction } from "../../workers/d1/link-extraction-queue"
import { listSavedLinksWithDataVersion } from "../../workers/d1/links"
import { processSavedLinkExtraction } from "../../workers/link-extraction-runner"
import { createDataChangedRecorder } from "../support/realtime-notifications"
import { createUserFactory } from "../support/worker-fixtures"

const NOW = 1_750_000_000_000

const createUser = createUserFactory(
  env.DB,
  NOW,
  () => "runner-test@example.com"
)

const createFileLink = (label: string): ExtractedLink => ({
  nodeKey: `runner:${label}`,
  url: `https://media.example/${encodeURIComponent(label)}`,
  label,
  type: "file",
  mediaNodeKind: "playable",
})

const playableLink: ExtractedLink = {
  nodeKey: "runner:file",
  url: "https://media.example/runner.mp4",
  label: "Runner video",
  type: "file",
  mediaNodeKind: "playable",
}

const enqueueLink = async (
  userId: string,
  url = `https://source.example/${crypto.randomUUID()}`
) => {
  const queued = await enqueueSavedLinkExtraction(env.DB, userId, {
    meta: EMPTY_LINK_METADATA_JSON,
    operationId: `runner:queue:${crypto.randomUUID()}`,
    url,
    title: "Queued extraction",
    now: Date.now(),
  })
  if (!queued.id) {
    throw new Error("Queued extraction did not return a Saved link id")
  }
  return { id: queued.id, url }
}

const withExtraction = async <Result>(
  extract: ExtractionServiceContract["extract"],
  run: () => Promise<Result>
): Promise<Result> => {
  const service = ExtractionService.of({
    extract,
    getMetadata: () => Effect.die(new Error("Unexpected metadata request")),
  })
  const runtime = ManagedRuntime.make(Layer.succeed(ExtractionService, service))
  // SAFETY: The runner's extraction effect is supplied by this test service.
  const getRuntimeSpy = vi
    .spyOn(runtimeModule, "getRuntime")
    .mockReturnValue(runtime as ReturnType<typeof runtimeModule.getRuntime>)
  try {
    return await run()
  } finally {
    getRuntimeSpy.mockRestore()
    await runtime.dispose()
  }
}

const processWithExtraction = (
  linkId: string,
  realtime: ReturnType<typeof createDataChangedRecorder>["realtime"],
  extract: ExtractionServiceContract["extract"]
) =>
  withExtraction(extract, () => {
    // SAFETY: This test uses Miniflare D1 and records the runner's realtime messages.
    const testEnvironment = testBindings({
      ...env,
      USER_REALTIME_ROOM: realtime,
    })
    return processSavedLinkExtraction(testEnvironment, env.DB, linkId)
  })

const createTestClock = () => {
  let now = Date.now()
  const dateNowSpy = vi.spyOn(Date, "now").mockImplementation(() => now)
  return {
    advance: (milliseconds: number) => {
      now += milliseconds
    },
    current: () => now,
    restore: () => dateNowSpy.mockRestore(),
  }
}

const countExtractionOperations = async (
  userId: string,
  linkId: string,
  command: string
): Promise<number> => {
  const result = await env.DB.prepare(
    "SELECT COUNT(*) AS count FROM link_command_operations WHERE user_id = ?1 AND link_id = ?2 AND command = ?3"
  )
    .bind(userId, linkId, command)
    .first<{ count: number }>()
  return result?.count ?? 0
}

const getExtractionAttemptCount = async (linkId: string): Promise<number> => {
  const result = await env.DB.prepare(
    "SELECT extraction_attempts FROM links WHERE id = ?1"
  )
    .bind(linkId)
    .first<{ extraction_attempts: number }>()
  return result?.extraction_attempts ?? 0
}

describe("link extraction runner", () => {
  it("settles completed links and delivers the final data version", async () => {
    const user = await createUser()
    const queued = await enqueueLink(user.id)
    const recorder = createDataChangedRecorder()

    await expect(
      processWithExtraction(queued.id, recorder.realtime, () =>
        Effect.succeed({ links: [playableLink] })
      )
    ).resolves.toBe(true)

    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      Date.now()
    )
    expect(snapshot.results[0]?.extractionState).toBe("complete")
    expect(recorder.deliveries.at(-1)).toEqual({
      userId: user.id,
      version: snapshot.dataVersion,
    })
  })

  it("claims and settles a manual retry after an earlier attempt", async () => {
    const user = await createUser()
    const queued = await enqueueLink(user.id)
    const recorder = createDataChangedRecorder()
    const extract = vi.fn(() => Effect.succeed({ links: [playableLink] }))

    await processWithExtraction(queued.id, recorder.realtime, extract)
    await enqueueSavedLinkExtraction(env.DB, user.id, {
      meta: EMPTY_LINK_METADATA_JSON,
      operationId: "runner:manual-retry",
      url: queued.url,
      now: Date.now(),
    })
    await expect(
      processWithExtraction(queued.id, recorder.realtime, extract)
    ).resolves.toBe(true)

    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      Date.now()
    )
    expect(snapshot.results[0]?.extractionState).toBe("complete")
    expect(extract).toHaveBeenCalledTimes(2)
    expect(extract.mock.calls[0]).not.toEqual(extract.mock.calls[1])
    await expect(
      countExtractionOperations(user.id, queued.id, "link-extraction-claim")
    ).resolves.toBe(2)
  })

  it("requeues a pending extraction with its retry delay", async () => {
    const user = await createUser()
    const queued = await enqueueLink(user.id)
    const recorder = createDataChangedRecorder()
    const startedAt = Date.now()

    await expect(
      processWithExtraction(queued.id, recorder.realtime, () =>
        Effect.succeed({ links: [], pending: { retryAfterSeconds: 30 } })
      )
    ).resolves.toBe(true)

    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      Date.now()
    )
    const extractionState = await env.DB.prepare(
      "SELECT extraction_attempts, extraction_available_at FROM links WHERE id = ?1"
    )
      .bind(queued.id)
      .first<{
        extraction_attempts: number
        extraction_available_at: number | null
      }>()
    const completedAt = Date.now()
    expect(snapshot.results[0]?.extractionState).toBe("queued")
    expect(extractionState?.extraction_attempts).toBe(1)
    expect(extractionState?.extraction_available_at).toBeGreaterThanOrEqual(
      startedAt + 30_000
    )
    expect(extractionState?.extraction_available_at).toBeLessThanOrEqual(
      completedAt + 30_000
    )
    expect(recorder.deliveries.at(-1)?.userId).toBe(user.id)
  })

  it("marks an empty extraction failed", async () => {
    const user = await createUser()
    const queued = await enqueueLink(user.id)
    const recorder = createDataChangedRecorder()

    await expect(
      processWithExtraction(queued.id, recorder.realtime, () =>
        Effect.succeed({ links: [] })
      )
    ).resolves.toBe(true)

    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      Date.now()
    )
    expect(snapshot.results[0]?.extractionState).toBe("failed")
    expect(snapshot.results[0]?.extractionError).toBe(
      "No playable links found. Try a different link."
    )
    expect(recorder.deliveries.at(-1)?.userId).toBe(user.id)
  })

  it("settles an extraction service error as failed", async () => {
    const user = await createUser()
    const queued = await enqueueLink(user.id)
    const recorder = createDataChangedRecorder()
    const extractionError = new ExtractionError({
      message: "UNSUPPORTED_URL",
      url: queued.url,
    })

    await expect(
      processWithExtraction(queued.id, recorder.realtime, () =>
        Effect.fail(extractionError)
      )
    ).resolves.toBe(true)

    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      Date.now()
    )
    expect(snapshot.results[0]?.extractionState).toBe("failed")
    await expect(getExtractionAttemptCount(queued.id)).resolves.toBe(1)
    expect(snapshot.results[0]?.extractionError).toBeTruthy()
    expect(recorder.deliveries.at(-1)?.userId).toBe(user.id)
    await expect(
      countExtractionOperations(user.id, queued.id, "link-extraction-pending")
    ).resolves.toBe(0)
    await expect(
      countExtractionOperations(user.id, queued.id, "link-extraction-settle")
    ).resolves.toBe(1)
  })

  it("keeps the Plugin that needs credentials on a failed Saved link", async () => {
    const user = await createUser()
    const queued = await enqueueLink(user.id)
    const recorder = createDataChangedRecorder()
    const extractionError = new ExtractionError({
      message: "AUTH_REQUIRED",
      url: queued.url,
      detail: "The index needs sign-in.",
      status: 401,
      credentialSource: {
        pluginServerId: "lynvo-plugin-server",
        pluginId: "example-drive-index",
        sourceName: "Example Drive Index",
        sourceCredentialKind: "http-basic",
      },
    })

    await processWithExtraction(queued.id, recorder.realtime, () =>
      Effect.fail(extractionError)
    )

    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      Date.now()
    )
    const [savedLink] = snapshot.results
    expect(savedLink?.extractionState).toBe("failed")
    const metadata: { source: object; debugLog: Array<object> } = JSON.parse(
      savedLink?.metaJson ?? "{}"
    )
    expect(metadata.source).toMatchObject({
      pluginServerId: "lynvo-plugin-server",
      pluginId: "example-drive-index",
      sourceName: "Example Drive Index",
      sourceCredentialKind: "http-basic",
    })
    expect(metadata.debugLog.at(-1)).toMatchObject({
      outcome: "failed",
      errorCode: "AUTH_REQUIRED",
      detail: "The index needs sign-in.",
      httpStatus: 401,
      pluginId: "example-drive-index",
    })
  })

  it("retries a transient failure and completes on the next attempt", async () => {
    const user = await createUser()
    const queued = await enqueueLink(user.id)
    const recorder = createDataChangedRecorder()
    const clock = createTestClock()
    let attempts = 0
    const extract: ExtractionServiceContract["extract"] = () => {
      attempts += 1
      return attempts === 1
        ? Effect.fail(
            new ExtractionError({
              message: "TEMPORARY_FAILURE",
              url: queued.url,
            })
          )
        : Effect.succeed({ links: [playableLink] })
    }

    try {
      await expect(
        processWithExtraction(queued.id, recorder.realtime, extract)
      ).resolves.toBe(true)

      const requeuedRow = await env.DB.prepare(
        "SELECT extraction_state, extraction_attempts, extraction_available_at FROM links WHERE id = ?1"
      )
        .bind(queued.id)
        .first<{
          extraction_state: string
          extraction_attempts: number
          extraction_available_at: number | null
        }>()
      expect(requeuedRow?.extraction_state).toBe("queued")
      expect(requeuedRow?.extraction_attempts).toBe(1)
      expect(requeuedRow?.extraction_available_at).toBe(
        clock.current() + LINK_EXTRACTION_TRANSIENT_RETRY_SECONDS * 1000
      )

      clock.advance(LINK_EXTRACTION_TRANSIENT_RETRY_SECONDS * 1000)
      await expect(
        processWithExtraction(queued.id, recorder.realtime, extract)
      ).resolves.toBe(true)
    } finally {
      clock.restore()
    }

    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      Date.now()
    )
    expect(attempts).toBe(2)
    expect(snapshot.results[0]?.extractionState).toBe("complete")
    await expect(getExtractionAttemptCount(queued.id)).resolves.toBe(2)
    expect(recorder.deliveries.at(-1)).toEqual({
      userId: user.id,
      version: snapshot.dataVersion,
    })
    await expect(
      countExtractionOperations(user.id, queued.id, "link-extraction-pending")
    ).resolves.toBe(1)
    await expect(
      countExtractionOperations(user.id, queued.id, "link-extraction-settle")
    ).resolves.toBe(1)
  })

  it("settles a transient failure after the transient attempt limit", async () => {
    const user = await createUser()
    const queued = await enqueueLink(user.id)
    const recorder = createDataChangedRecorder()
    const clock = createTestClock()
    const extract: ExtractionServiceContract["extract"] = () =>
      Effect.fail(
        new ExtractionError({
          message: "TEMPORARY_FAILURE",
          url: queued.url,
        })
      )

    try {
      for (
        let attempt = 0;
        attempt < LINK_EXTRACTION_MAX_TRANSIENT_ATTEMPTS;
        attempt += 1
      ) {
        await expect(
          processWithExtraction(queued.id, recorder.realtime, extract)
        ).resolves.toBe(true)
        clock.advance(LINK_EXTRACTION_TRANSIENT_RETRY_SECONDS * 1000)
      }
    } finally {
      clock.restore()
    }

    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      Date.now()
    )
    expect(snapshot.results[0]?.extractionState).toBe("failed")
    await expect(getExtractionAttemptCount(queued.id)).resolves.toBe(
      LINK_EXTRACTION_MAX_TRANSIENT_ATTEMPTS
    )
    await expect(
      countExtractionOperations(user.id, queued.id, "link-extraction-pending")
    ).resolves.toBe(LINK_EXTRACTION_MAX_TRANSIENT_ATTEMPTS - 1)
    await expect(
      countExtractionOperations(user.id, queued.id, "link-extraction-settle")
    ).resolves.toBe(1)
  })

  it("keeps requeueing a deferred extraction past the transient attempt limit", async () => {
    const user = await createUser()
    const queued = await enqueueLink(user.id)
    const recorder = createDataChangedRecorder()
    const clock = createTestClock()
    const extract: ExtractionServiceContract["extract"] = () =>
      Effect.succeed({ links: [], pending: { retryAfterSeconds: 30 } })

    try {
      for (
        let attempt = 0;
        attempt < LINK_EXTRACTION_MAX_ATTEMPTS - 1;
        attempt += 1
      ) {
        await expect(
          processWithExtraction(queued.id, recorder.realtime, extract)
        ).resolves.toBe(true)
        clock.advance(30_000)
      }
    } finally {
      clock.restore()
    }

    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      Date.now()
    )
    expect(snapshot.results[0]?.extractionState).toBe("queued")
    await expect(getExtractionAttemptCount(queued.id)).resolves.toBe(
      LINK_EXTRACTION_MAX_ATTEMPTS - 1
    )
    await expect(
      countExtractionOperations(user.id, queued.id, "link-extraction-pending")
    ).resolves.toBe(LINK_EXTRACTION_MAX_ATTEMPTS - 1)
    await expect(
      countExtractionOperations(user.id, queued.id, "link-extraction-settle")
    ).resolves.toBe(0)
  })

  it("names a completed untitled folder from its episode contents", async () => {
    const user = await createUser()
    const queued = await enqueueLink(
      user.id,
      `https://index.example/fallback?id=${crypto.randomUUID()}`
    )
    const recorder = createDataChangedRecorder()

    await expect(
      processWithExtraction(queued.id, recorder.realtime, () =>
        Effect.succeed({
          links: [
            createFileLink("Agent.Kim.Reactivated.S01E01.1080p.WEB-DL.mkv"),
            createFileLink("Agent.Kim.Reactivated.S01E02.1080p.WEB-DL.mkv"),
          ],
          meta: {
            schemaVersion: 3 as const,
            pluginId: "bhadoo-google-drive-index",
          },
        })
      )
    ).resolves.toBe(true)

    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      Date.now()
    )
    expect(snapshot.results[0]?.title).toBe("Agent Kim Reactivated S01")
  })

  it("numbers untitled folders that cannot be named from contents", async () => {
    const user = await createUser()
    const recorder = createDataChangedRecorder()
    const extractUnnamedFolder = () =>
      Effect.succeed({
        links: [createFileLink("cover.jpg")],
        meta: {
          schemaVersion: 3 as const,
          pluginId: "bhadoo-google-drive-index",
        },
      })
    const first = await enqueueLink(
      user.id,
      `https://index.example/fallback?id=${crypto.randomUUID()}`
    )
    const second = await enqueueLink(
      user.id,
      `https://index.example/fallback?id=${crypto.randomUUID()}`
    )

    await processWithExtraction(
      first.id,
      recorder.realtime,
      extractUnnamedFolder
    )
    await processWithExtraction(
      second.id,
      recorder.realtime,
      extractUnnamedFolder
    )

    const snapshot = await listSavedLinksWithDataVersion(
      env.DB,
      user.id,
      Date.now()
    )
    const titlesById = new Map(
      snapshot.results.map((link) => [link.id, link.title])
    )
    expect(titlesById.get(first.id)).toBe("Folder")
    expect(titlesById.get(second.id)).toBe("Folder (2)")
  })
})
