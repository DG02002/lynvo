import { Schema } from "effect"
import {
  canonicalizeMediaArtworkTitle,
  MediaArtworkResponseSchema,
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
import {
  MEDIA_ARTWORK_API_TIMEOUT_MS,
  MEDIA_ARTWORK_BATCH_SIZE,
  MEDIA_ARTWORK_CACHE_STORAGE_PREFIX,
  MEDIA_ARTWORK_CACHE_VERSION,
  MEDIA_ARTWORK_FLUSH_DELAY_MS,
  MEDIA_ARTWORK_FOUND_TTL_MS,
  MEDIA_ARTWORK_NOT_FOUND_TTL_MS,
} from "~/lib/constants"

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

// A transient failure is stored as a marker rather than an absent entry: an
// absent entry reads as "still loading", which would keep the row on its
// skeleton until a reload.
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
const storageCheckedMediaArtworkKeys = new Set<string>()
let mediaArtworkFlushTimer: ReturnType<typeof setTimeout> | undefined

interface CachedMediaArtworkEntry {
  readonly value: MediaArtworkResult | null
  readonly expiresAt: number
  readonly titleMatchVersion?: number
}

const toMediaArtworkCacheKey = (key: string): string =>
  `${MEDIA_ARTWORK_CACHE_STORAGE_PREFIX}${key}`

const sweepExpiredMediaArtworkCache = (): void => {
  if (globalThis.localStorage === undefined) {
    return
  }
  try {
    const expiredKeys: Array<string> = []
    for (let index = localStorage.length - 1; index >= 0; index -= 1) {
      const storageKey = localStorage.key(index)
      if (!storageKey?.startsWith(MEDIA_ARTWORK_CACHE_STORAGE_PREFIX)) {
        continue
      }
      const cachedEntry = localStorage.getItem(storageKey)
      if (cachedEntry === null) {
        continue
      }
      try {
        // SAFETY: untrusted storage JSON; unreadable entries are swept too
        const parsedEntry = JSON.parse(cachedEntry) as CachedMediaArtworkEntry
        if (
          !parsedEntry ||
          !Number.isFinite(parsedEntry.expiresAt) ||
          parsedEntry.expiresAt <= Date.now()
        ) {
          expiredKeys.push(storageKey)
        }
      } catch {
        expiredKeys.push(storageKey)
      }
    }
    for (const storageKey of expiredKeys) {
      localStorage.removeItem(storageKey)
    }
  } catch {
    // Storage access can throw in private modes; the sweep is best-effort.
  }
}

sweepExpiredMediaArtworkCache()

const readCachedMediaArtwork = (
  key: string
): MediaArtworkResult | null | undefined => {
  if (globalThis.localStorage === undefined) {
    return undefined
  }
  try {
    const cachedEntry = localStorage.getItem(toMediaArtworkCacheKey(key))
    if (cachedEntry === null) {
      return undefined
    }
    // SAFETY: untrusted storage JSON; malformed shapes fall through to the catch below
    const parsedEntry = JSON.parse(cachedEntry) as CachedMediaArtworkEntry
    if (
      !parsedEntry ||
      !Number.isFinite(parsedEntry.expiresAt) ||
      parsedEntry.expiresAt <= Date.now()
    ) {
      localStorage.removeItem(toMediaArtworkCacheKey(key))
      return undefined
    }
    if (
      isUnresolvedMediaArtworkResult(parsedEntry.value) &&
      !isCurrentMediaArtworkTitleMatchVersion(parsedEntry.titleMatchVersion)
    ) {
      localStorage.removeItem(toMediaArtworkCacheKey(key))
      return undefined
    }
    return parsedEntry.value ?? null
  } catch {
    return undefined
  }
}

const writeCachedMediaArtwork = (
  key: string,
  value: MediaArtworkResult | null
): void => {
  if (globalThis.localStorage === undefined) {
    return
  }
  const hasResolvedArtwork = Boolean(value?.posterPath || value?.stillPath)
  try {
    const cacheEntry: CachedMediaArtworkEntry = {
      value,
      titleMatchVersion: MEDIA_ARTWORK_TITLE_MATCH_VERSION,
      expiresAt:
        Date.now() +
        (hasResolvedArtwork
          ? MEDIA_ARTWORK_FOUND_TTL_MS
          : MEDIA_ARTWORK_NOT_FOUND_TTL_MS),
    }
    localStorage.setItem(
      toMediaArtworkCacheKey(key),
      JSON.stringify(cacheEntry)
    )
  } catch {
    // Storage quota or private-mode failures must never break lookups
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

// Reading the browser cache here, during render, lets a cached poster paint
// with its card instead of one frame later. Each key is read once.
export const getMediaArtworkSnapshotForKey = (
  key: string
): MediaArtworkSnapshot => {
  if (
    !mediaArtworkResults.has(key) &&
    !storageCheckedMediaArtworkKeys.has(key)
  ) {
    storageCheckedMediaArtworkKeys.add(key)
    const cachedResult = readCachedMediaArtwork(key)
    if (cachedResult !== undefined) {
      mediaArtworkResults.set(key, cachedResult)
    }
  }
  return mediaArtworkResults.get(key)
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
  // A consumer asking again (such as a remount) retries a failed lookup.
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
    return Schema.decodeUnknownSync(MediaArtworkResponseSchema)(
      await response.json()
    )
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
        // Provider-transient failures arrive as data with a marker; treat
        // them like transport failures so the next mount retries instead
        // of negative-caching a day of missing posters.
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
      // Transient failures are not negative-cached: the marker is not
      // persisted, so the next mount retries instead of hiding posters for
      // the whole session.
      mediaArtworkResults.set(key, MEDIA_ARTWORK_LOOKUP_FAILED)
      notifyMediaArtworkListeners(key)
    })
  }
}
