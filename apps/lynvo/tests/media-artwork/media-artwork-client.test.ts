import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  MEDIA_ARTWORK_CACHE_STORAGE_PREFIX,
  MEDIA_ARTWORK_CACHE_VERSION,
  MEDIA_ARTWORK_FLUSH_DELAY_MS,
} from "~/lib/constants"

import type { MediaArtworkRequest } from "../../shared/api-contracts"
import { createMemoryStorage } from "../memory-storage"

const importMediaArtworkClient = async () => {
  vi.resetModules()
  return await import("~/features/links/media-artwork/media-artwork-client")
}

const flushArtworkRequests = async () => {
  await vi.advanceTimersByTimeAsync(MEDIA_ARTWORK_FLUSH_DELAY_MS)
}

const artworkRequest: MediaArtworkRequest = {
  mediaKind: "movie",
  title: "Sample Feature",
  year: 2017,
}

beforeEach(() => {
  vi.stubGlobal("localStorage", createMemoryStorage())
  vi.useFakeTimers()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("media artwork client cache", () => {
  it("canonicalizes artwork titles consistently for cache keys", async () => {
    const client = await importMediaArtworkClient()

    expect(
      client.getMediaArtworkKey({
        ...artworkRequest,
        title: "  ＳAMPLE FEATURE  ",
      })
    ).toBe(client.getMediaArtworkKey(artworkRequest))
  })

  it("keeps strict title lookups separate from fuzzy artwork cache entries", async () => {
    const client = await importMediaArtworkClient()
    const strictRequest = {
      mediaKind: "tv" as const,
      title: "Breaking Bad",
      requireExactTitleMatch: true,
    }
    const flexibleRequest = {
      mediaKind: "tv" as const,
      title: "Breaking Bad",
    }

    expect(client.getMediaArtworkKey(strictRequest)).not.toBe(
      client.getMediaArtworkKey(flexibleRequest)
    )
  })

  it("does not reuse entries from the previous artwork cache namespace", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ results: [{ posterPath: "/current.jpg" }] }),
        {
          headers: { "Content-Type": "application/json" },
        }
      )
    )
    vi.stubGlobal("fetch", fetchMock)

    const client = await importMediaArtworkClient()
    const currentArtworkKey = client.getMediaArtworkKey(artworkRequest)
    const previousVersion = MEDIA_ARTWORK_CACHE_VERSION - 1
    const previousArtworkKey = currentArtworkKey.replace(
      `v${MEDIA_ARTWORK_CACHE_VERSION}|`,
      `v${previousVersion}|`
    )
    expect(previousArtworkKey).not.toBe(currentArtworkKey)
    const previousStoragePrefix = MEDIA_ARTWORK_CACHE_STORAGE_PREFIX.replace(
      `v${MEDIA_ARTWORK_CACHE_VERSION}:`,
      `v${previousVersion}:`
    )
    expect(previousStoragePrefix).not.toBe(MEDIA_ARTWORK_CACHE_STORAGE_PREFIX)
    localStorage.setItem(
      previousStoragePrefix + previousArtworkKey,
      JSON.stringify({
        value: { posterPath: "/previous.jpg" },
        expiresAt: Date.now() + 60_000,
      })
    )

    const artworkKey = client.getMediaArtworkKey(artworkRequest)
    client.requestMediaArtwork(artworkKey, artworkRequest)
    await flushArtworkRequests()

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(client.getMediaArtworkForKey(artworkKey)).toEqual({
      posterPath: "/current.jpg",
    })
  })

  it("serves repeat lookups from local storage after a reload", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ results: [{ posterPath: "/poster.jpg" }] }),
        {
          headers: { "Content-Type": "application/json" },
        }
      )
    )
    vi.stubGlobal("fetch", fetchMock)

    const client = await importMediaArtworkClient()
    const artworkKey = client.getMediaArtworkKey(artworkRequest)
    client.requestMediaArtwork(artworkKey, artworkRequest)
    await flushArtworkRequests()

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(client.getMediaArtworkForKey(artworkKey)).toEqual({
      posterPath: "/poster.jpg",
    })
    expect(
      localStorage.getItem(MEDIA_ARTWORK_CACHE_STORAGE_PREFIX + artworkKey)
    ).toContain("/poster.jpg")

    const reloadedClient = await importMediaArtworkClient()
    reloadedClient.requestMediaArtwork(artworkKey, artworkRequest)
    await flushArtworkRequests()

    expect(reloadedClient.getMediaArtworkForKey(artworkKey)).toEqual({
      posterPath: "/poster.jpg",
    })
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it("reads cached artwork on the first render after a reload, before any request", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ results: [{ posterPath: "/poster.jpg" }] }),
          { headers: { "Content-Type": "application/json" } }
        )
      )
    vi.stubGlobal("fetch", fetchMock)
    const client = await importMediaArtworkClient()
    const artworkKey = client.getMediaArtworkKey(artworkRequest)
    client.requestMediaArtwork(artworkKey, artworkRequest)
    await flushArtworkRequests()

    const reloadedClient = await importMediaArtworkClient()

    expect(reloadedClient.getMediaArtworkForKey(artworkKey)).toEqual({
      posterPath: "/poster.jpg",
    })
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it("refetches entries whose cache lifetime has expired", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ results: [{}] }), {
        headers: { "Content-Type": "application/json" },
      })
    )
    vi.stubGlobal("fetch", fetchMock)

    const client = await importMediaArtworkClient()
    const artworkKey = client.getMediaArtworkKey(artworkRequest)
    localStorage.setItem(
      MEDIA_ARTWORK_CACHE_STORAGE_PREFIX + artworkKey,
      JSON.stringify({
        value: { posterPath: "/stale.jpg" },
        expiresAt: Date.now() - 1,
      })
    )

    client.requestMediaArtwork(artworkKey, artworkRequest)
    await flushArtworkRequests()

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(client.getMediaArtworkForKey(artworkKey)).toEqual({})
    expect(
      localStorage.getItem(MEDIA_ARTWORK_CACHE_STORAGE_PREFIX + artworkKey)
    ).not.toContain("/stale.jpg")
  })

  it("does not reuse results stored under the legacy artwork key", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [{ stillPath: "/correct.jpg", episodeTitle: "A" }],
        }),
        {
          headers: { "Content-Type": "application/json" },
        }
      )
    )
    vi.stubGlobal("fetch", fetchMock)

    const client = await importMediaArtworkClient()
    const legacyArtworkKey = [
      artworkRequest.providerId ?? "",
      artworkRequest.mediaKind,
      artworkRequest.title.normalize("NFKC").toLocaleLowerCase(),
      artworkRequest.year ?? "",
      artworkRequest.seasonNumber ?? "",
      artworkRequest.episodeNumber ?? "",
    ].join("|")
    localStorage.setItem(
      MEDIA_ARTWORK_CACHE_STORAGE_PREFIX + legacyArtworkKey,
      JSON.stringify({
        value: {
          stillPath: "/wrong.jpg",
          episodeTitle: "The Sample Battle",
        },
        expiresAt: Date.now() + 60_000,
      })
    )

    const artworkKey = client.getMediaArtworkKey(artworkRequest)
    expect(artworkKey).not.toBe(legacyArtworkKey)
    client.requestMediaArtwork(artworkKey, artworkRequest)
    await flushArtworkRequests()

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(client.getMediaArtworkForKey(artworkKey)).toEqual({
      stillPath: "/correct.jpg",
      episodeTitle: "A",
    })
  })

  it("does not persist transient lookup failures", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("offline"))
    vi.stubGlobal("fetch", fetchMock)

    const client = await importMediaArtworkClient()
    const artworkKey = client.getMediaArtworkKey(artworkRequest)
    client.requestMediaArtwork(artworkKey, artworkRequest)
    await flushArtworkRequests()

    expect(client.getMediaArtworkForKey(artworkKey)).toBeUndefined()
    expect(
      localStorage.getItem(MEDIA_ARTWORK_CACHE_STORAGE_PREFIX + artworkKey)
    ).toBeNull()

    const reloadedClient = await importMediaArtworkClient()
    reloadedClient.requestMediaArtwork(artworkKey, artworkRequest)
    await flushArtworkRequests()

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe("Media artwork client key episode titles", () => {
  it("keys episode requests by their filename episode title", async () => {
    const client = await importMediaArtworkClient()
    const episodeRequest = {
      mediaKind: "tv" as const,
      title: "Kaiju No 8",
      seasonNumber: 4,
      episodeNumber: 1,
    }

    const titledKey = client.getMediaArtworkKey({
      ...episodeRequest,
      episodeTitle: "The Platoon Leaders Real Feelings",
    })
    expect(titledKey).not.toBe(client.getMediaArtworkKey(episodeRequest))
    expect(titledKey).not.toBe(
      client.getMediaArtworkKey({
        ...episodeRequest,
        episodeTitle: "The Vice Captains Troubles",
      })
    )
    expect(
      client.getMediaArtworkKey({
        ...episodeRequest,
        episodeTitle: "  THE platoon leaders real feelings ",
      })
    ).toBe(titledKey)
  })
})

describe("Media artwork client key collection members", () => {
  it("keys a collection request by every member, ignoring folder order", async () => {
    const client = await importMediaArtworkClient()
    const collectionRequest = {
      title: "Sample Saga Folder",
      collectionMembers: [
        { title: "Sample Film One", year: 2001 },
        { title: "Sample Film Two", year: 2002 },
        { title: "Sample Film Three", year: 2003 },
      ],
      collectionQueries: ["sample saga"],
    }

    const collectionKey = client.getMediaArtworkKey(collectionRequest)
    expect(
      client.getMediaArtworkKey({
        ...collectionRequest,
        collectionMembers: collectionRequest.collectionMembers.toReversed(),
      })
    ).toBe(collectionKey)
    expect(
      client.getMediaArtworkKey({
        ...collectionRequest,
        collectionMembers: collectionRequest.collectionMembers.slice(0, 2),
      })
    ).not.toBe(collectionKey)
  })

  it("keys a collection request by its queries", async () => {
    const client = await importMediaArtworkClient()
    const collectionRequest = {
      title: "Sample Saga Folder",
      collectionMembers: [
        { title: "Sample Film One", year: 2001 },
        { title: "Sample Film Two", year: 2002 },
      ],
      collectionQueries: ["sample saga"],
    }

    expect(
      client.getMediaArtworkKey({
        ...collectionRequest,
        collectionQueries: ["sample saga", "sample films"],
      })
    ).not.toBe(client.getMediaArtworkKey(collectionRequest))
    expect(
      client.getMediaArtworkKey({
        title: "Sample Film One",
        mediaKind: "movie",
        year: 2001,
      })
    ).not.toBe(client.getMediaArtworkKey(collectionRequest))
  })
})
