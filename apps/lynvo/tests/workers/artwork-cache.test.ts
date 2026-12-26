import { describe, expect, it, vi } from "vitest"

import { MEDIA_ARTWORK_CACHE_VERSION } from "../../app/lib/constants"
import { lookupMediaArtworkCached } from "../../workers/media-metadata/artwork-cache"
import { requestUrl } from "../support/request-inspection"

const TMDB_TOKEN = "test-token"

interface TmdbFixturePayloadItem {
  readonly name?: string
  readonly release_date?: string
  readonly id?: number
  readonly title?: string
  readonly poster_path?: string | null
}

interface TmdbFixturePayload extends TmdbFixturePayloadItem {
  readonly parts?: Array<TmdbFixturePayloadItem>
  readonly id?: number
  readonly title?: string
  readonly poster_path?: string | null
  readonly results?: ReadonlyArray<TmdbFixturePayloadItem>
}

const jsonResponse = (payload: TmdbFixturePayload): Response =>
  new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "content-type": "application/json" },
  })

const createTmdbFetch = () =>
  vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
    const url = requestUrl(input)
    if (url.includes("/movie/42")) {
      return jsonResponse({
        id: 42,
        title: "Cache Test",
        poster_path: "/poster.jpg",
      })
    }
    return jsonResponse({
      results: [{ id: 42, title: "Cache Test", poster_path: "/poster.jpg" }],
    })
  })

const createFailingTmdbFetch = () =>
  vi.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
      new Response("upstream unavailable", { status: 502 })
  )

const expectedCandidate = {
  providerId: 42,
  title: "Cache Test",
  mediaKind: "movie" as const,
  posterPath: "/poster.jpg",
}

const getArtworkCacheUrl = async (
  canonicalRequest: ReadonlyArray<unknown>,
  cacheVersion?: number
) => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(canonicalRequest))
  )
  const cacheKey = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
  const versionPath = cacheVersion === undefined ? "" : `v${cacheVersion}/`
  return `https://lynvo-tmdb-artwork-cache.internal/${versionPath}${cacheKey}.json`
}

describe("media artwork cache", () => {
  it("serves repeat lookups from the cache instead of TMDB", async () => {
    const fetchMock = createTmdbFetch()
    const pendingCacheWrites: Array<Promise<unknown>> = []
    const dependencies = {
      waitUntil: (promise: Promise<unknown>) => {
        pendingCacheWrites.push(promise)
      },
      fetch: fetchMock,
    }
    const requests = [{ title: "Cache Test", mediaKind: "movie" as const }]
    const first = await lookupMediaArtworkCached(
      { TMDB_API_READ_ACCESS_TOKEN: TMDB_TOKEN },
      requests,
      dependencies
    )
    expect(first).toEqual([
      {
        posterPath: "/poster.jpg",
        identity: { providerId: 42, title: "Cache Test" },
        candidates: [expectedCandidate],
      },
    ])
    // One search plus one work-details pass for the logo and genres.
    expect(fetchMock).toHaveBeenCalledTimes(2)

    await Promise.all(pendingCacheWrites)
    const cached = await (
      globalThis.caches as CacheStorage & { default: Cache }
    ).default.match(
      await getArtworkCacheUrl(
        ["cache test", "movie", null, null, null, null],
        MEDIA_ARTWORK_CACHE_VERSION
      )
    )
    expect(cached).toBeDefined()

    const second = await lookupMediaArtworkCached(
      { TMDB_API_READ_ACCESS_TOKEN: TMDB_TOKEN },
      requests,
      dependencies
    )
    expect(second).toEqual([
      {
        posterPath: "/poster.jpg",
        identity: { providerId: 42, title: "Cache Test" },
        candidates: [expectedCandidate],
      },
    ])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("does not serve a stored provider-id lookup from the title lookup's cache entry", async () => {
    const fetchMock = createTmdbFetch()
    const dependencies = {
      waitUntil: () => {},
      fetch: fetchMock,
    }
    const titleRequest = { title: "Cache Test", mediaKind: "movie" as const }
    await lookupMediaArtworkCached(
      { TMDB_API_READ_ACCESS_TOKEN: TMDB_TOKEN },
      [titleRequest],
      dependencies
    )

    const byId = await lookupMediaArtworkCached(
      { TMDB_API_READ_ACCESS_TOKEN: TMDB_TOKEN },
      [{ ...titleRequest, providerId: 42 }],
      dependencies
    )
    // Without the id in the cache key, the id-based request would reuse the
    // title-based entry (with its search candidates) and never hit the
    // details endpoint.
    expect(
      fetchMock.mock.calls.some((call) =>
        requestUrl(call[0]).includes("/movie/42")
      )
    ).toBe(true)
    expect(byId).toEqual([
      {
        posterPath: "/poster.jpg",
        identity: { providerId: 42, title: "Cache Test" },
      },
    ])
  })

  it("keeps exact-title folder lookups separate from fuzzy cache entries", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      if (url.includes("/tv/1396")) {
        return jsonResponse({
          id: 1396,
          title: "Breaking Bad",
          poster_path: "/breaking-bad.jpg",
        })
      }
      return jsonResponse({
        results: [
          { id: 1396, title: "Breaking Bad", poster_path: "/breaking-bad.jpg" },
        ],
      })
    })
    const dependencies = {
      waitUntil: () => {},
      fetch: fetchMock,
    }
    const fuzzyRequest = { mediaKind: "tv" as const, title: "Breaking Ba" }
    const exactRequest = { ...fuzzyRequest, requireExactTitleMatch: true }

    const fuzzyResult = await lookupMediaArtworkCached(
      { TMDB_API_READ_ACCESS_TOKEN: TMDB_TOKEN },
      [fuzzyRequest],
      dependencies
    )
    const exactResult = await lookupMediaArtworkCached(
      { TMDB_API_READ_ACCESS_TOKEN: TMDB_TOKEN },
      [exactRequest],
      dependencies
    )

    expect(fuzzyResult[0]?.posterPath).toBe("/breaking-bad.jpg")
    expect(exactResult[0]?.posterPath).toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it("looks up an episode again when its filename title is new to the cache", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      if (url.includes("/search/tv?")) {
        return jsonResponse({
          results: [{ id: 42, name: "Cache Show", poster_path: "/show.jpg" }],
        })
      }
      return new Response(JSON.stringify({ status_message: "Not found" }), {
        status: 404,
      })
    })
    const dependencies = {
      waitUntil: () => {},
      fetch: fetchMock,
    }
    const episodeRequest = {
      title: "Cache Show",
      seasonNumber: 4,
      episodeNumber: 1,
    }
    await lookupMediaArtworkCached(
      { TMDB_API_READ_ACCESS_TOKEN: TMDB_TOKEN },
      [episodeRequest],
      dependencies
    )
    const callsBeforeTitledLookup = fetchMock.mock.calls.length

    const titled = await lookupMediaArtworkCached(
      { TMDB_API_READ_ACCESS_TOKEN: TMDB_TOKEN },
      [{ ...episodeRequest, episodeTitle: "Some Episode Title" }],
      dependencies
    )

    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBeforeTitledLookup)
    expect(titled).toEqual([
      {
        posterPath: "/show.jpg",
        identity: { providerId: 42, title: "Cache Show" },
        candidates: [
          {
            providerId: 42,
            title: "Cache Show",
            mediaKind: "tv",
            posterPath: "/show.jpg",
          },
        ],
      },
    ])
  })

  it("ignores a negative entry from the previous cache namespace", async () => {
    const title = "Legacy Cache Test"
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      jsonResponse({
        results: [{ id: 84, title, poster_path: "/legacy-poster.jpg" }],
      })
    )
    const dependencies = {
      waitUntil: () => {},
      fetch: fetchMock,
    }
    const requests = [{ title, mediaKind: "movie" as const }]
    const legacyCacheUrl = await getArtworkCacheUrl(
      [title.toLowerCase(), "movie", null, null, null, null],
      MEDIA_ARTWORK_CACHE_VERSION - 1
    )
    await (globalThis.caches as CacheStorage & { default: Cache }).default.put(
      legacyCacheUrl,
      new Response(JSON.stringify({}), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    )

    const result = await lookupMediaArtworkCached(
      { TMDB_API_READ_ACCESS_TOKEN: TMDB_TOKEN },
      requests,
      dependencies
    )

    expect(fetchMock).toHaveBeenCalled()
    expect(result[0]).toMatchObject({
      posterPath: "/legacy-poster.jpg",
      identity: { providerId: 84, title },
    })
  })

  it("does not cache transient upstream failures", async () => {
    const fetchMock = createFailingTmdbFetch()
    const dependencies = {
      waitUntil: () => {},
      fetch: fetchMock,
    }
    const requests = [{ title: "Failure Test", mediaKind: "movie" as const }]
    const first = await lookupMediaArtworkCached(
      { TMDB_API_READ_ACCESS_TOKEN: TMDB_TOKEN },
      requests,
      dependencies
    )
    const second = await lookupMediaArtworkCached(
      { TMDB_API_READ_ACCESS_TOKEN: TMDB_TOKEN },
      requests,
      dependencies
    )
    expect(first).toEqual([{ failed: true }])
    expect(second).toEqual([{ failed: true }])
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1)
  })

  it("caches a collection lookup under its own key, apart from a title lookup of its first film", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      if (url.includes("/search/collection?query=Saga")) {
        return jsonResponse({
          results: [{ id: 900, name: "Saga Collection" }],
        })
      }
      if (url.includes("/collection/900")) {
        return jsonResponse({
          id: 900,
          name: "Saga Collection",
          poster_path: "/saga.jpg",
          parts: [
            { title: "Saga Alpha", release_date: "2001-06-01" },
            { title: "Saga Beta", release_date: "2002-06-01" },
          ],
        })
      }
      if (url.includes("/search/movie?query=Saga+Alpha")) {
        return jsonResponse({
          results: [
            { id: 42, title: "Saga Alpha", release_date: "2001-06-01" },
          ],
        })
      }
      return jsonResponse({ results: [] })
    })
    const pendingCacheWrites: Array<Promise<unknown>> = []
    const dependencies = {
      waitUntil: (promise: Promise<unknown>) => {
        pendingCacheWrites.push(promise)
      },
      fetch: fetchMock,
    }
    const collectionRequest = {
      title: "Saga Folder",
      collectionMembers: [
        { title: "Saga Alpha", year: 2001 },
        { title: "Saga Beta", year: 2002 },
      ],
      collectionQueries: ["Saga"],
    }
    const collectionResult = {
      posterPath: "/saga.jpg",
      collection: { providerId: 900, title: "Saga Collection" },
    }
    const first = await lookupMediaArtworkCached(
      { TMDB_API_READ_ACCESS_TOKEN: TMDB_TOKEN },
      [collectionRequest],
      dependencies
    )
    expect(first).toEqual([collectionResult])

    await Promise.all(pendingCacheWrites)
    const cached = await (
      globalThis.caches as CacheStorage & { default: Cache }
    ).default.match(
      await getArtworkCacheUrl(
        [
          "saga folder",
          null,
          null,
          null,
          null,
          null,
          'collection:[[["saga alpha",2001],["saga beta",2002]],["Saga"]]',
        ],
        MEDIA_ARTWORK_CACHE_VERSION
      )
    )
    expect(cached).toBeDefined()

    const callsAfterFirstLookup = fetchMock.mock.calls.length
    const second = await lookupMediaArtworkCached(
      { TMDB_API_READ_ACCESS_TOKEN: TMDB_TOKEN },
      [collectionRequest],
      dependencies
    )
    expect(second).toEqual([collectionResult])
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirstLookup)

    const titleResult = await lookupMediaArtworkCached(
      { TMDB_API_READ_ACCESS_TOKEN: TMDB_TOKEN },
      [{ title: "Saga Alpha", year: 2001, mediaKind: "movie" as const }],
      dependencies
    )
    expect(titleResult[0]).not.toHaveProperty("collection")
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsAfterFirstLookup)
  })
})
