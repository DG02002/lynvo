import { env } from "cloudflare:workers"
import { describe, expect, it } from "vitest"

import { SAVED_LINK_BULK_DELETE_LIMIT } from "../../shared/api-contracts"
import { DOCS_SEED_MANAGED_USAGE_OPERATION_ID_PREFIX } from "../../shared/docs-seed-constants"
import {
  DATA_VERSION_RESPONSE_HEADER,
  LINK_LIMIT_BYTES,
} from "../../workers/constants"
import { getDataVersion } from "../../workers/d1/data-version"
import {
  decryptSavedLinkExtractionCredential,
  getSavedLinkExtractionCredential,
} from "../../workers/d1/saved-link-extraction-credentials"
import {
  DEVELOPMENT_AUTH_EMAIL,
  DEVELOPMENT_AUTH_USER_ID,
} from "../../workers/d1/sessions"
import { testBindings } from "../support/bindings"
import {
  createSessionForFactory,
  createUserFactory,
} from "../support/worker-fixtures"
import { dispatchRequest } from "./request"

const NOW = 1_750_000_000_000

const createUser = createUserFactory(
  env.DB,
  NOW,
  () => `data-routes-${crypto.randomUUID()}@example.com`
)
const createSessionFor = createSessionForFactory(env.DB)

const dataApiRequest = (
  path: string,
  session: { readonly id: string; readonly userId: string },
  init: RequestInit = {}
): Request => {
  const headers = new Headers(init.headers)
  if (!headers.has("Origin")) {
    headers.set("Origin", "https://lynvo.test")
  }
  headers.set("x-lynvo-expected-user-id", session.userId)
  headers.set("x-lynvo-expected-session-id", session.id)
  headers.set(
    "Cookie",
    `lynvo_session=${session.id}; csrf-token=${btoa(JSON.stringify("test-csrf-token"))}`
  )
  headers.set("X-CSRF-Token", "test-csrf-token")
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json")
  }
  return new Request(`https://lynvo.test${path}`, { ...init, headers })
}

// SAFETY: Callers provide the response body contract produced by the route under test.
const readJsonBody = async <Body>(response: Response): Promise<Body> =>
  (await response.json()) as Body

const emptyMetadataJson = () =>
  JSON.stringify({
    schemaVersion: 3,
    source: {},
    extraction: { extractedLinks: [] },
    playback: { openedUrls: [], resolvedMirrors: {} },
  })

describe("d1 data routes", () => {
  it("persists only authenticated native shares", async () => {
    const user = await createUser()
    const session = await createSessionFor(user.id)
    const url = "https://example.com/video.mp4"
    for (const [site, origin, saved] of [
      ["cross-site", "https://other.test", false],
      ["none", "https://other.test", false],
      ["none", "https://lynvo.test", true],
    ] as const) {
      const response = await dispatchRequest(
        new Request("https://lynvo.test/api/share", {
          method: "POST",
          headers: {
            Cookie: `lynvo_session=${session.id}`,
            Origin: origin,
            "Sec-Fetch-Site": site,
          },
          body: new URLSearchParams({ url }),
        }),
        env
      )
      expect(response.status).toBe(303)
      expect(response.headers.get("location")).toBe(
        saved ? "/save" : `/save#share=${encodeURIComponent(url)}`
      )
      expect(
        await env.DB.prepare("SELECT url FROM links WHERE user_id = ?")
          .bind(user.id)
          .first("url")
      ).toBe(saved ? url : null)
    }
  })
  it("accepts requests without a cookie in local no-auth mode", async () => {
    // SAFETY: This fixture provides the local Worker bindings needed by the route.
    const response = await dispatchRequest(
      new Request("https://lynvo.test/api/data/links"),
      testBindings({
        ...env,
        ENVIRONMENT: "development",
        LYNVO_NO_AUTH: "true",
      })
    )

    expect(response.status).toBe(200)
    const body = await readJsonBody<{ links: Array<unknown> }>(response)
    expect(body.links).toEqual([])
    expect(response.headers.get(DATA_VERSION_RESPONSE_HEADER)).toBe("1")
    await expect(
      env.DB.prepare("SELECT email FROM users WHERE id = ?1")
        .bind(DEVELOPMENT_AUTH_USER_ID)
        .first<{ email: string }>()
    ).resolves.toEqual({ email: DEVELOPMENT_AUTH_EMAIL })
  })

  it("rejects unauthenticated requests with a session-expired failure", async () => {
    const response = await dispatchRequest(
      new Request("https://lynvo.test/api/data/links"),
      env
    )
    expect(response.status).toBe(401)
    const body = await readJsonBody<{ failure: { kind: string } }>(response)
    expect(body.failure.kind).toBe("session-expired")
  })

  it.each([
    new Headers({ Origin: "https://evil.example" }),
    new Headers({ "Sec-Fetch-Site": "cross-site" }),
  ])("rejects cross-origin mutations with a csrf failure", async (headers) => {
    const user = await createUser()
    const session = await createSessionFor(user.id)
    const response = await dispatchRequest(
      dataApiRequest("/api/data/links/clear", session, {
        method: "POST",
        headers,
      }),
      env
    )
    expect(response.status).toBe(403)
    const body = await readJsonBody<{ failure: { kind: string } }>(response)
    expect(body.failure.kind).toBe("csrf-expired")
  })

  it("creates links through the API with replay dedupe and version echo", async () => {
    const user = await createUser()
    const sessionA = await createSessionFor(user.id)
    const sessionB = await createSessionFor(user.id)

    const listBefore = await dispatchRequest(
      dataApiRequest("/api/data/links", sessionB),
      env
    )
    expect(listBefore.headers.get(DATA_VERSION_RESPONSE_HEADER)).toBe("1")
    const beforeBody = await readJsonBody<{
      links: Array<unknown>
      dataVersion: number
    }>(listBefore)
    expect(beforeBody.links).toHaveLength(0)

    const operationId = crypto.randomUUID()
    const createResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/create-or-update", sessionA, {
        method: "POST",
        body: JSON.stringify({
          operationId,
          url: "https://example.com/route-create",
          title: "Route created",
          meta: emptyMetadataJson(),
        }),
      }),
      env
    )
    expect(createResponse.status).toBe(200)
    const created = await readJsonBody<{
      id: string
      replayed: boolean
      dataVersion: number
    }>(createResponse)
    expect(created.replayed).toBe(false)
    expect(created.dataVersion).toBe(2)

    const replayResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/create-or-update", sessionA, {
        method: "POST",
        body: JSON.stringify({
          operationId,
          url: "https://example.com/route-create",
          title: "Route created",
          meta: emptyMetadataJson(),
        }),
      }),
      env
    )
    const replayed = await readJsonBody<{
      id: string | null
      replayed: boolean
      dataVersion: number
    }>(replayResponse)
    expect(replayed.replayed).toBe(true)
    expect(replayed.id).toBe(created.id)
    expect(replayed.dataVersion).toBe(2)

    const listAfter = await dispatchRequest(
      dataApiRequest("/api/data/links", sessionB),
      env
    )
    const afterBody = await readJsonBody<{
      links: Array<{ id: string; url: string; title: string | null }>
    }>(listAfter)
    expect(afterBody.links).toHaveLength(1)
    expect(afterBody.links[0]?.id).toBe(created.id)
    expect(afterBody.links[0]?.title).toBe("Route created")
    expect(listAfter.headers.get(DATA_VERSION_RESPONSE_HEADER)).toBe(
      String(replayed.dataVersion)
    )
  })

  it("accepts seeded timestamps and failed extraction only in no-auth development mode", async () => {
    const fixtureNow = Date.now() - 2 * 24 * 60 * 60 * 1000
    // SAFETY: The Cloudflare test environment supplies the generated Env bindings; only the two local development flags are overridden.
    const developmentEnvironment = testBindings({
      ...env,
      ENVIRONMENT: "development",
      LYNVO_NO_AUTH: "true",
    })
    const response = await dispatchRequest(
      new Request("https://lynvo.test/api/data/links/create-or-update", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://lynvo.test",
        },
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          url: "https://drive.example.invalid/failed-fixture",
          title: "Failed fixture",
          meta: emptyMetadataJson(),
          seedFixture: {
            createdAt: fixtureNow,
            extractionFailure: "The Plugin could not resolve this Source URL.",
          },
        }),
      }),
      developmentEnvironment
    )

    expect(response.status).toBe(200)
    const created = await readJsonBody<{ id: string }>(response)
    const snapshot = await dispatchRequest(
      new Request("https://lynvo.test/api/data/links"),
      developmentEnvironment
    )
    const body = await readJsonBody<{
      links: Array<{
        id: string
        createdAt: number
        extractionState: string
        extractionError: string | null
      }>
    }>(snapshot)
    expect(body.links).toEqual([
      expect.objectContaining({
        id: created.id,
        createdAt: fixtureNow,
        extractionState: "failed",
        extractionError: "The Plugin could not resolve this Source URL.",
      }),
    ])
  })

  it("rejects seeded fixture overrides outside no-auth development mode", async () => {
    const user = await createUser()
    const session = await createSessionFor(user.id)
    const response = await dispatchRequest(
      dataApiRequest("/api/data/links/create-or-update", session, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          url: "https://drive.example.invalid/forbidden-fixture",
          meta: emptyMetadataJson(),
          seedFixture: { createdAt: Date.now() - 86_400_000 },
        }),
      }),
      env
    )

    expect(response.status).toBe(400)
  })

  it("seeds one managed usage row through the no-auth public data API", async () => {
    // SAFETY: The Cloudflare test environment supplies the generated Env bindings; only the two local development flags are overridden.
    const developmentEnvironment = testBindings({
      ...env,
      ENVIRONMENT: "development",
      LYNVO_NO_AUTH: "true",
    })
    const notificationVersions: Array<number> = []
    // SAFETY: Preserve the generated bindings while replacing only realtime with a capture stub.
    const developmentEnvironmentWithRealtime = testBindings({
      ...developmentEnvironment,
      USER_REALTIME_ROOM: {
        getByName: () => ({
          fetch: async (input: RequestInfo | URL) => {
            const notification =
              typeof input !== "string" && "url" in input
                ? input
                : new Request(input)
            // SAFETY: This internal endpoint receives the version sent by notifyAccountDataChangedSafely.
            const body = await notification.json<{ version: number }>()
            notificationVersions.push(body.version)
            return Response.json({ delivered: true })
          },
        }),
      },
    })
    const operationId = `${DOCS_SEED_MANAGED_USAGE_OPERATION_ID_PREFIX}2025-06-01`
    const seedUsage = () =>
      new Request("https://lynvo.test/api/data/usage/docs-seed", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://lynvo.test",
        },
        body: JSON.stringify({ operationId }),
      })

    const firstSeed = await dispatchRequest(
      seedUsage(),
      developmentEnvironmentWithRealtime
    )
    expect(firstSeed.status).toBe(200)
    const firstSeedBody = await readJsonBody<{ dataVersion: number }>(firstSeed)
    expect(firstSeed.headers.get(DATA_VERSION_RESPONSE_HEADER)).toBe(
      String(firstSeedBody.dataVersion)
    )
    const secondSeed = await dispatchRequest(
      seedUsage(),
      developmentEnvironmentWithRealtime
    )
    expect(secondSeed.status).toBe(200)
    const secondSeedBody = await readJsonBody<{ dataVersion: number }>(
      secondSeed
    )
    expect(secondSeed.headers.get(DATA_VERSION_RESPONSE_HEADER)).toBe(
      String(secondSeedBody.dataVersion)
    )
    expect(notificationVersions).toEqual([
      firstSeedBody.dataVersion,
      secondSeedBody.dataVersion,
    ])

    const usageResponse = await dispatchRequest(
      new Request("https://lynvo.test/api/data/usage"),
      developmentEnvironment
    )
    const usage = await readJsonBody<{
      metrics: Array<{ id: string; used: number }>
    }>(usageResponse)
    expect(usage.metrics).toEqual([
      expect.objectContaining({
        id: "lynvo-plugin-server-operations",
        used: 1,
      }),
      expect.objectContaining({
        id: "lynvo-plugin-server-extractions",
        used: 1,
      }),
    ])
  })

  it("rejects the managed usage fixture outside no-auth development mode", async () => {
    const user = await createUser()
    const session = await createSessionFor(user.id)
    const response = await dispatchRequest(
      dataApiRequest("/api/data/usage/docs-seed", session, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://lynvo.test",
        },
        body: JSON.stringify({
          operationId: `${DOCS_SEED_MANAGED_USAGE_OPERATION_ID_PREFIX}2025-06-01`,
        }),
      }),
      env
    )

    expect(response.status).toBe(404)
  })

  it("sanitizes queued source URLs and encrypts their transient credentials", async () => {
    const user = await createUser()
    const session = await createSessionFor(user.id)
    const targetUrl = "https://index.example.com/0:/Shows/"
    const credentialedUrl = `https://viewer:secret@${targetUrl.slice("https://".length)}`
    const encryptionEnvironment = {
      PLUGIN_CREDENTIAL_ENCRYPTION_KEY: btoa(
        "0123456789abcdef0123456789abcdef"
      ),
    }
    const response = await dispatchRequest(
      dataApiRequest("/api/data/links/create-or-update", session, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          url: credentialedUrl,
          meta: emptyMetadataJson(),
          extractionState: "queued",
        }),
      }),
      // SAFETY: This fixture includes the encryption key binding required by the route.
      { ...env, ...encryptionEnvironment }
    )
    expect(response.status).toBe(200)
    const created = await readJsonBody<{ id: string }>(response)
    const savedLink = await env.DB.prepare(
      "SELECT url FROM links WHERE id = ?1"
    )
      .bind(created.id)
      .first<{ url: string }>()
    expect(savedLink?.url).toBe(targetUrl)

    const storedCredential = await getSavedLinkExtractionCredential(
      env.DB,
      user.id,
      created.id
    )
    await expect(
      decryptSavedLinkExtractionCredential(
        encryptionEnvironment,
        storedCredential!,
        { userId: user.id, targetUrl }
      )
    ).resolves.toEqual({ username: "viewer", password: "secret" })

    const listed = await dispatchRequest(
      dataApiRequest("/api/data/links", session),
      env
    )
    const listedBody = await readJsonBody<{ links: Array<{ url: string }> }>(
      listed
    )
    expect(listedBody.links[0]?.url).toBe(targetUrl)
  })

  it("refuses wrong-user access to link mutations", async () => {
    const owner = await createUser()
    const stranger = await createUser()
    const ownerSession = await createSessionFor(owner.id)
    const strangerSession = await createSessionFor(stranger.id)

    const createResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/create-or-update", ownerSession, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          url: "https://example.com/owned",
          meta: emptyMetadataJson(),
        }),
      }),
      env
    )
    const created = await readJsonBody<{ id: string }>(createResponse)

    const deleteResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/delete", strangerSession, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          id: created.id,
        }),
      }),
      env
    )
    expect(deleteResponse.status).toBe(404)
    const body = await readJsonBody<{ failure: { kind: string } }>(
      deleteResponse
    )
    expect(body.failure.kind).toBe("validation")

    const updateResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/update-meta", strangerSession, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          id: created.id,
          meta: emptyMetadataJson(),
        }),
      }),
      env
    )
    expect(updateResponse.status).toBe(404)
  })

  it("applies metadata operations and reports the bumped version", async () => {
    const user = await createUser()
    const session = await createSessionFor(user.id)
    const createResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/create-or-update", session, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          url: "https://example.com/opened",
          meta: emptyMetadataJson(),
        }),
      }),
      env
    )
    const created = await readJsonBody<{ id: string; dataVersion: number }>(
      createResponse
    )

    const markOpenedResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/apply-metadata-operation", session, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          id: created.id,
          operation: {
            kind: "markOpened",
            linkUrl: "https://media.example/video.mp4",
          },
        }),
      }),
      env
    )
    expect(markOpenedResponse.status).toBe(200)
    const applied = await readJsonBody<{
      success: boolean
      dataVersion: number
    }>(markOpenedResponse)
    expect(applied.success).toBe(true)
    expect(applied.dataVersion).toBe(created.dataVersion + 1)
  })

  it("stores the picked artwork identity through the setArtwork operation", async () => {
    const user = await createUser()
    const session = await createSessionFor(user.id)
    const createResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/create-or-update", session, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          url: "https://example.com/artwork",
          meta: emptyMetadataJson(),
        }),
      }),
      env
    )
    const created = await readJsonBody<{ id: string; dataVersion: number }>(
      createResponse
    )

    const setArtworkResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/apply-metadata-operation", session, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          id: created.id,
          operation: {
            kind: "setArtwork",
            providerId: 42,
            title: "Test Feature",
            year: 2021,
            mediaKind: "movie",
          },
        }),
      }),
      env
    )
    expect(setArtworkResponse.status).toBe(200)
    const applied = await readJsonBody<{ success: boolean }>(setArtworkResponse)
    expect(applied.success).toBe(true)

    const row = await env.DB.prepare("SELECT meta_json FROM links WHERE id = ?")
      .bind(created.id)
      .first<{ meta_json: string }>()
    // SAFETY: meta_json was just written by createOrUpdate with this shape.
    const metadata = JSON.parse(row?.meta_json ?? "{}") as {
      artwork?: { providerId: number; mediaKind?: string }
    }
    expect(metadata.artwork?.providerId).toBe(42)
    expect(metadata.artwork?.mediaKind).toBe("movie")
  })

  it("maps oversized links to a link-too-large failure", async () => {
    const user = await createUser()
    const session = await createSessionFor(user.id)
    const paddedMetadata = JSON.stringify({
      schemaVersion: 3,
      source: { padding: "x".repeat(LINK_LIMIT_BYTES) },
      extraction: { extractedLinks: [] },
      playback: { openedUrls: [], resolvedMirrors: {} },
    })
    const response = await dispatchRequest(
      dataApiRequest("/api/data/links/create-or-update", session, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          url: "https://example.com/huge",
          meta: paddedMetadata,
        }),
      }),
      env
    )
    expect(response.status).toBe(422)
    const body = await readJsonBody<{
      failure: { kind: string; sizeBytes: number; limitBytes: number }
    }>(response)
    expect(body.failure.kind).toBe("link-too-large")
    expect(body.failure.limitBytes).toBe(LINK_LIMIT_BYTES)
  })

  it("deletes many links in one request and rejects batches over the limit", async () => {
    const user = await createUser()
    const session = await createSessionFor(user.id)
    const createLinkByUrl = async (url: string) => {
      const response = await dispatchRequest(
        dataApiRequest("/api/data/links/create-or-update", session, {
          method: "POST",
          body: JSON.stringify({
            operationId: crypto.randomUUID(),
            url,
            meta: emptyMetadataJson(),
          }),
        }),
        env
      )
      return await readJsonBody<{ id: string }>(response)
    }
    const firstLink = await createLinkByUrl("https://example.com/bulk-first")
    const secondLink = await createLinkByUrl("https://example.com/bulk-second")

    const tooManyResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/delete-many", session, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          ids: Array.from(
            { length: SAVED_LINK_BULK_DELETE_LIMIT + 1 },
            (_, index) => `missing-link-${index}`
          ),
        }),
      }),
      env
    )
    expect(tooManyResponse.status).toBe(400)

    const deleteResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/delete-many", session, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          ids: [firstLink.id, secondLink.id],
        }),
      }),
      env
    )
    const deleted = await readJsonBody<{
      success: boolean
      replayed: boolean
      deletedLinks: number
      dataVersion: number
    }>(deleteResponse)
    expect(deleted).toMatchObject({
      success: true,
      replayed: false,
      deletedLinks: 2,
    })
    expect(deleteResponse.headers.get(DATA_VERSION_RESPONSE_HEADER)).toBe(
      String(deleted.dataVersion)
    )

    const listResponse = await dispatchRequest(
      dataApiRequest("/api/data/links", session),
      env
    )
    const listed = await readJsonBody<{ links: Array<unknown> }>(listResponse)
    expect(listed.links).toHaveLength(0)
  })

  it("deletes by id and clears all links through the API", async () => {
    const user = await createUser()
    const session = await createSessionFor(user.id)
    const createLinkByUrl = async (url: string) => {
      const response = await dispatchRequest(
        dataApiRequest("/api/data/links/create-or-update", session, {
          method: "POST",
          body: JSON.stringify({
            operationId: crypto.randomUUID(),
            url,
            meta: emptyMetadataJson(),
          }),
        }),
        env
      )
      return await readJsonBody<{ id: string; dataVersion: number }>(response)
    }
    const firstLink = await createLinkByUrl("https://example.com/first")
    const secondLink = await createLinkByUrl("https://example.com/second")

    const deleteResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/delete", session, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          id: firstLink.id,
        }),
      }),
      env
    )
    const deleted = await readJsonBody<{
      success: boolean
      dataVersion: number
    }>(deleteResponse)
    expect(deleted.success).toBe(true)
    expect(deleted.dataVersion).toBeGreaterThan(secondLink.dataVersion)

    const clearResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/clear", session, {
        method: "POST",
        body: JSON.stringify({ operationId: crypto.randomUUID() }),
      }),
      env
    )
    const cleared = await readJsonBody<{
      success: boolean
      deletedLinks: number
      dataVersion: number
    }>(clearResponse)
    expect(cleared.success).toBe(true)
    expect(cleared.deletedLinks).toBe(1)

    const listResponse = await dispatchRequest(
      dataApiRequest("/api/data/links", session),
      env
    )
    const list = await readJsonBody<{ links: Array<unknown> }>(listResponse)
    expect(list.links).toHaveLength(0)
  })

  it("delivers the data-changed broadcast before the mutation response", async () => {
    const user = await createUser()
    const session = await createSessionFor(user.id)
    const createResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/create-or-update", session, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          url: "https://example.com/notification-test",
          meta: emptyMetadataJson(),
        }),
      }),
      env
    )
    expect(createResponse.status).toBe(200)

    let openRoomFetch: () => void = () => undefined
    const heldRoomResponse = new Promise<Response>((resolve) => {
      openRoomFetch = () => resolve(Response.json({ delivered: true }))
    })
    let signalRoomFetch: () => void = () => undefined
    const roomFetchStarted = new Promise<void>((resolve) => {
      signalRoomFetch = resolve
    })
    const deliveries: Array<{
      userId: string
      url: string
      body: unknown
    }> = []

    const responsePromise = dispatchRequest(
      dataApiRequest("/api/data/links/clear", session, {
        method: "POST",
        body: JSON.stringify({ operationId: crypto.randomUUID() }),
      }),
      // SAFETY: The stub only captures the realtime notification; every
      // other binding keeps its pooled value.
      testBindings({
        ...env,
        USER_REALTIME_ROOM: {
          getByName: (userId: string) => ({
            fetch: async (input: RequestInfo) => {
              const notification =
                typeof input !== "string" && "url" in input
                  ? input
                  : new Request(input)
              deliveries.push({
                userId,
                url: notification.url,
                body: JSON.parse(await notification.clone().text()),
              })
              signalRoomFetch()
              return heldRoomResponse
            },
          }),
        },
      })
    )

    // Wait for the route to reach the realtime room, then drain microtasks.
    // The held room response cannot settle, so the mutation response must
    // still be pending here; a route that broadcast in the background
    // instead of awaiting it would have settled during the drain.
    const earlyOutcome = await Promise.race([
      roomFetchStarted.then(() => "room" as const),
      responsePromise.then(() => "response" as const),
    ])
    if (earlyOutcome !== "room") {
      const earlyResponse = await responsePromise
      throw new Error(
        `mutation settled before reaching the realtime room: ${earlyResponse.status} ${await earlyResponse.text()}`
      )
    }
    let responseSettled = false
    void responsePromise.then(
      () => {
        responseSettled = true
        return responseSettled
      },
      () => {
        responseSettled = true
        return responseSettled
      }
    )
    for (let index = 0; index < 25; index += 1) {
      await Promise.resolve()
    }
    expect(responseSettled).toBe(false)

    openRoomFetch()
    const response = await responsePromise
    expect(response.status).toBe(200)
    const cleared = await readJsonBody<{
      success: boolean
      dataVersion: number
    }>(response)
    expect(cleared.success).toBe(true)
    expect(deliveries).toEqual([
      {
        userId: user.id,
        url: "https://realtime.internal/notify-data-changed",
        body: { version: cleared.dataVersion },
      },
    ])
  })

  it("reads usage metrics and storage settings through the API", async () => {
    const user = await createUser()
    const session = await createSessionFor(user.id)

    const usageResponse = await dispatchRequest(
      dataApiRequest("/api/data/usage", session),
      env
    )
    expect(usageResponse.status).toBe(200)
    const usage = await readJsonBody<{
      metrics: Array<{ id: string; used: number; limit: number }>
    }>(usageResponse)
    expect(usage.metrics.length).toBeGreaterThanOrEqual(2)

    const settingsResponse = await dispatchRequest(
      dataApiRequest("/api/data/storage-settings", session),
      env
    )
    const settings = await readJsonBody<{
      retentionDays: number
      savedLinkCount: number
      storageLimitBytes: number
    }>(settingsResponse)
    expect(settings.retentionDays).toBe(30)
    expect(settings.savedLinkCount).toBe(0)

    const patchResponse = await dispatchRequest(
      dataApiRequest("/api/data/storage-settings", session, {
        method: "PATCH",
        body: JSON.stringify({ days: 7 }),
      }),
      env
    )
    expect(patchResponse.status).toBe(200)
    const patched = await readJsonBody<{
      success: boolean
      dataVersion: number
    }>(patchResponse)
    expect(patched.success).toBe(true)

    const invalidPatch = await dispatchRequest(
      dataApiRequest("/api/data/storage-settings", session, {
        method: "PATCH",
        body: JSON.stringify({ days: 10 }),
      }),
      env
    )
    expect(invalidPatch.status).toBe(400)
  })

  it("advances the echoed version for every account session after a mutation", async () => {
    const user = await createUser()
    const sessionA = await createSessionFor(user.id)
    const sessionB = await createSessionFor(user.id)

    const versionBefore = await getDataVersion(env.DB, user.id)
    await dispatchRequest(
      dataApiRequest("/api/data/links/create-or-update", sessionA, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          url: "https://example.com/converge",
          meta: emptyMetadataJson(),
        }),
      }),
      env
    )

    const listResponse = await dispatchRequest(
      dataApiRequest("/api/data/links", sessionB),
      env
    )
    const list = await readJsonBody<{ dataVersion?: number }>(listResponse)
    const echoedVersion = Number(
      listResponse.headers.get(DATA_VERSION_RESPONSE_HEADER)
    )
    expect(echoedVersion).toBe(versionBefore + 1)
    expect(echoedVersion).toBeGreaterThan(1)
    expect(list.dataVersion === undefined || list.dataVersion > 0).toBe(true)
  })

  it("echoes the write's data version on mutation responses", async () => {
    const user = await createUser()
    const session = await createSessionFor(user.id)
    const createResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/create-or-update", session, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          url: "https://example.com/mutation-echo",
          meta: emptyMetadataJson(),
        }),
      }),
      env
    )
    const created = await readJsonBody<{
      id?: string
      success: boolean
      dataVersion: number
    }>(createResponse)
    expect(createResponse.headers.get(DATA_VERSION_RESPONSE_HEADER)).toBe(
      String(created.dataVersion)
    )

    const deleteResponse = await dispatchRequest(
      dataApiRequest("/api/data/links/delete", session, {
        method: "POST",
        body: JSON.stringify({
          operationId: crypto.randomUUID(),
          id: created.id,
        }),
      }),
      env
    )
    const deleted = await readJsonBody<{
      success: boolean
      dataVersion: number
    }>(deleteResponse)
    expect(deleted.success).toBe(true)
    expect(deleted.dataVersion).toBeGreaterThan(created.dataVersion)
    expect(deleteResponse.headers.get(DATA_VERSION_RESPONSE_HEADER)).toBe(
      String(deleted.dataVersion)
    )
  })

  it("returns the post-deletion version from storage settings updates", async () => {
    const user = await createUser()
    const session = await createSessionFor(user.id)
    const created = await readJsonBody<{ id: string; dataVersion: number }>(
      await dispatchRequest(
        dataApiRequest("/api/data/links/create-or-update", session, {
          method: "POST",
          body: JSON.stringify({
            operationId: crypto.randomUUID(),
            url: "https://example.com/retention-sweep",
            meta: emptyMetadataJson(),
          }),
        }),
        env
      )
    )
    // The retention write backfills expires_at from created_at before the
    // sweep, so age the link itself rather than its expiry.
    await env.DB.prepare("UPDATE links SET created_at = 1 WHERE id = ?1")
      .bind(created.id)
      .run()

    const patchResponse = await dispatchRequest(
      dataApiRequest("/api/data/storage-settings", session, {
        method: "PATCH",
        body: JSON.stringify({ days: 7, deleteExpiredLinks: true }),
      }),
      env
    )
    const patched = await readJsonBody<{
      success: boolean
      deletedLinks: number
      dataVersion: number
    }>(patchResponse)
    expect(patched.success).toBe(true)
    expect(patched.deletedLinks).toBe(1)
    // The deletion is the second owned write; its version, not the retention
    // update's, is the response's.
    expect(patched.dataVersion).toBeGreaterThan(created.dataVersion)
    expect(patched.dataVersion).toBe(await getDataVersion(env.DB, user.id))
    expect(patchResponse.headers.get(DATA_VERSION_RESPONSE_HEADER)).toBe(
      String(patched.dataVersion)
    )
  })
})
