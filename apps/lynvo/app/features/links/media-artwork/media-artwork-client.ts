import {
  list,
  nonempty,
  nullable,
  numeric,
  optional,
  struct,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import {
  canonicalizeMediaArtworkTitle,
  MediaArtworkResponseSchema,
  MediaArtworkResultSchema,
} from "~shared/api-contracts"
import type {
  MediaArtworkRequest,
  MediaArtworkResponse,
  MediaArtworkResult,
} from "~shared/api-contracts"
import {
  getMediaArtworkCollectionCacheKeyParts,
  getMediaArtworkEpisodeTitleCacheKeyParts,
  getMediaArtworkTitleMatchCacheKeyParts,
  isCurrentMediaArtworkTitleMatchVersion,
  isUnresolvedMediaArtworkResult,
  MEDIA_ARTWORK_TITLE_MATCH_VERSION,
} from "~shared/media-artwork-cache"

import { requestSameOrigin } from "~/lib/api/client"
import { readStorageJson, writeStorageItem } from "~/lib/browser-storage"
import {
  MEDIA_ARTWORK_API_TIMEOUT_MS,
  MEDIA_ARTWORK_BATCH_SIZE,
  MEDIA_ARTWORK_CACHE_ENTRY_LIMIT,
  MEDIA_ARTWORK_CACHE_STORAGE_KEY,
  MEDIA_ARTWORK_CACHE_VERSION,
  MEDIA_ARTWORK_FLUSH_DELAY_MS,
  MEDIA_ARTWORK_FOUND_TTL_MS,
  MEDIA_ARTWORK_NOT_FOUND_TTL_MS,
} from "~/lib/constants"
import { whenIdle } from "~/lib/when-idle"

export const getMediaArtworkKey = (request: MediaArtworkRequest): string => {
  const keyParts = [
    `v${MEDIA_ARTWORK_CACHE_VERSION}`,
    request.providerId ?? "",
    request.mediaKind,
    canonicalizeMediaArtworkTitle(request.title),
    request.year ?? "",
    request.seasonNumber ?? "",
    request.episodeNumber ?? "",
  ]
  keyParts.push(
    ...getMediaArtworkTitleMatchCacheKeyParts(request),
    ...getMediaArtworkEpisodeTitleCacheKeyParts(request),
    ...getMediaArtworkCollectionCacheKeyParts(request)
  )
  return keyParts.join("|")
}
export const MEDIA_ARTWORK_LOOKUP_FAILED = Symbol("media-artwork-lookup-failed")

export type MediaArtworkSnapshot =
  | MediaArtworkResult
  | null
  | typeof MEDIA_ARTWORK_LOOKUP_FAILED
  | undefined

const mediaArtworkResults = new Map<
  string,
  MediaArtworkResult | null | typeof MEDIA_ARTWORK_LOOKUP_FAILED
>()
const mediaArtworkListeners = new Map<string, Set<() => void>>()
const pendingMediaArtworkRequests = new Map<string, MediaArtworkRequest>()
let mediaArtworkFlushTimer: ReturnType<typeof setTimeout> | undefined

const cachedMediaArtworkEntrySchema = struct({
  key: nonempty,
  value: nullable(MediaArtworkResultSchema),
  expiresAt: numeric,
  titleMatchVersion: optional(numeric),
})
const mediaArtworkCacheSchema = list(cachedMediaArtworkEntrySchema)

type CachedMediaArtworkEntry = typeof cachedMediaArtworkEntrySchema.Type

let storedMediaArtwork: Map<string, CachedMediaArtworkEntry> | undefined
let isMediaArtworkWriteScheduled = false

const isUsableEntry = (entry: CachedMediaArtworkEntry): boolean =>
  entry.expiresAt > Date.now() &&
  (!isUnresolvedMediaArtworkResult(entry.value) ||
    isCurrentMediaArtworkTitleMatchVersion(entry.titleMatchVersion))

const openMediaArtworkCache = (): Map<string, CachedMediaArtworkEntry> => {
  storedMediaArtwork ??= new Map(
    (
      readStorageJson(
        MEDIA_ARTWORK_CACHE_STORAGE_KEY,
        mediaArtworkCacheSchema
      ) ?? []
    )
      .filter(isUsableEntry)
      .map((entry) => [entry.key, entry])
  )
  return storedMediaArtwork
}

const persistMediaArtworkCache = (): void => {
  isMediaArtworkWriteScheduled = false
  writeStorageItem(
    MEDIA_ARTWORK_CACHE_STORAGE_KEY,
    JSON.stringify(
      [...openMediaArtworkCache().values()].slice(
        -MEDIA_ARTWORK_CACHE_ENTRY_LIMIT
      )
    )
  )
}

const writeCachedMediaArtwork = (
  key: string,
  value: MediaArtworkResult | null
): void => {
  const cache = openMediaArtworkCache()
  cache.delete(key)
  cache.set(key, {
    key,
    value,
    titleMatchVersion: MEDIA_ARTWORK_TITLE_MATCH_VERSION,
    expiresAt:
      Date.now() +
      (value?.posterPath || value?.stillPath
        ? MEDIA_ARTWORK_FOUND_TTL_MS
        : MEDIA_ARTWORK_NOT_FOUND_TTL_MS),
  })
  if (!isMediaArtworkWriteScheduled) {
    isMediaArtworkWriteScheduled = true
    whenIdle(persistMediaArtworkCache)
  }
}

const notifyMediaArtworkListeners = (key: string): void => {
  for (const listener of mediaArtworkListeners.get(key) ?? []) {
    listener()
  }
}

export const subscribeToMediaArtwork = (
  key: string,
  listener: () => void
): (() => void) => {
  const keyListeners = mediaArtworkListeners.get(key) ?? new Set()
  keyListeners.add(listener)
  mediaArtworkListeners.set(key, keyListeners)
  return () => {
    keyListeners.delete(listener)
    if (keyListeners.size === 0) {
      mediaArtworkListeners.delete(key)
    }
  }
}

export const getMediaArtworkSnapshotForKey = (
  key: string
): MediaArtworkSnapshot => {
  if (!mediaArtworkResults.has(key)) {
    const cached = openMediaArtworkCache().get(key)
    if (cached) {
      mediaArtworkResults.set(key, cached.value)
    }
  }
  return mediaArtworkResults.get(key)
}

export const seedMediaArtwork = (
  key: string,
  value: MediaArtworkResult
): void => {
  if (mediaArtworkResults.get(key)) {
    return
  }
  mediaArtworkResults.set(key, value)
  notifyMediaArtworkListeners(key)
}

export const getMediaArtworkForKey = (
  key: string
): MediaArtworkResult | null | undefined => {
  const snapshot = getMediaArtworkSnapshotForKey(key)
  return snapshot === MEDIA_ARTWORK_LOOKUP_FAILED ? undefined : snapshot
}

const scheduleMediaArtworkFlush = (): void => {
  if (mediaArtworkFlushTimer !== undefined) {
    return
  }
  mediaArtworkFlushTimer = setTimeout(() => {
    mediaArtworkFlushTimer = undefined
    void flushPendingMediaArtwork()
  }, MEDIA_ARTWORK_FLUSH_DELAY_MS)
}

export const requestMediaArtwork = (
  key: string,
  request: MediaArtworkRequest
): void => {
  if (mediaArtworkResults.get(key) === MEDIA_ARTWORK_LOOKUP_FAILED) {
    mediaArtworkResults.delete(key)
  }
  if (mediaArtworkResults.has(key) || pendingMediaArtworkRequests.has(key)) {
    return
  }
  const cachedResult = getMediaArtworkForKey(key)
  if (cachedResult !== undefined) {
    notifyMediaArtworkListeners(key)
    return
  }
  pendingMediaArtworkRequests.set(key, request)
  scheduleMediaArtworkFlush()
}

export const fetchMediaArtwork = async (
  requests: ReadonlyArray<MediaArtworkRequest>,
  signal?: AbortSignal
): Promise<MediaArtworkResponse> => {
  const response = await requestSameOrigin("/api/data/media-artwork", {
    headers: { Accept: "application/json" },
    includeSessionIdentityHeaders: false,
    method: "POST",
    payload: { requests },
    signal,
    timeoutMs: MEDIA_ARTWORK_API_TIMEOUT_MS,
  })
  if (!response.ok) {
    throw new Error("Media artwork lookup failed.")
  }
  try {
    return MediaArtworkResponseSchema.parse(await response.json())
  } catch {
    throw new Error("Media artwork response was invalid.")
  }
}

const flushPendingMediaArtwork = async (): Promise<void> => {
  const batchEntries = [...pendingMediaArtworkRequests.entries()].slice(
    0,
    MEDIA_ARTWORK_BATCH_SIZE
  )
  if (batchEntries.length === 0) {
    return
  }
  for (const [key] of batchEntries) {
    pendingMediaArtworkRequests.delete(key)
  }
  if (pendingMediaArtworkRequests.size > 0) {
    scheduleMediaArtworkFlush()
  }

  try {
    const parsed = await fetchMediaArtwork(
      batchEntries.map(([, request]) => request)
    )
    batchEntries.forEach(([key], index) => {
      const lookupResult = parsed.results[index] ?? null
      if (lookupResult?.failed) {
        mediaArtworkResults.set(key, MEDIA_ARTWORK_LOOKUP_FAILED)
        notifyMediaArtworkListeners(key)
        return
      }
      mediaArtworkResults.set(key, lookupResult)
      writeCachedMediaArtwork(key, lookupResult)
      notifyMediaArtworkListeners(key)
    })
  } catch {
    batchEntries.forEach(([key]) => {
      mediaArtworkResults.set(key, MEDIA_ARTWORK_LOOKUP_FAILED)
      notifyMediaArtworkListeners(key)
    })
  }
}
