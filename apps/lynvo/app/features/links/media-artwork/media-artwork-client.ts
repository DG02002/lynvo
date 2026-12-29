import {
  list,
  nonempty,
  nullable,
  numeric,
  optional,
  struct,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import {
  MediaArtworkResponseSchema,
  MediaArtworkResultSchema,
} from "@lynvo/lynvo-plugin-server/artwork-contracts"
import type {
  MediaArtworkRequest,
  MediaArtworkResponse,
  MediaArtworkResult,
} from "@lynvo/lynvo-plugin-server/artwork-contracts"
import { canonicalizeMediaArtworkTitle } from "~shared/api-contracts"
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
  MEDIA_ARTWORK_FOUND_TTL_MS,
  MEDIA_ARTWORK_NOT_FOUND_TTL_MS,
} from "~/lib/constants"
import { prefersLessData } from "~/lib/prefers-less-data"
import { getReducedVisualEffectsEnabled } from "~/lib/settings/reduced-visual-effects-preference"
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
const loadingMediaArtworkKeys = new Set<string>()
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
const ARTWORK_CACHE_PERSIST_DELAY_MS = 2000
let persistTimer: ReturnType<typeof setTimeout>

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
  clearTimeout(persistTimer)
  persistTimer = setTimeout(
    () => whenIdle(persistMediaArtworkCache),
    ARTWORK_CACHE_PERSIST_DELAY_MS
  )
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

const getMediaArtworkForKey = (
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
    flushPendingMediaArtwork()
  })
}

export const requestMediaArtwork = (
  key: string,
  request: MediaArtworkRequest
): void => {
  if (mediaArtworkResults.get(key) === MEDIA_ARTWORK_LOOKUP_FAILED) {
    mediaArtworkResults.delete(key)
  }
  if (
    mediaArtworkResults.has(key) ||
    pendingMediaArtworkRequests.has(key) ||
    loadingMediaArtworkKeys.has(key)
  ) {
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

export const preloadMediaArtwork = (
  request: MediaArtworkRequest | undefined
): Promise<MediaArtworkResult | null | undefined> => {
  if (!request) {
    return Promise.resolve(undefined)
  }
  const key = getMediaArtworkKey(request)
  const known = getMediaArtworkForKey(key)
  if (known !== undefined && !known?.canTryTvMaze) {
    return Promise.resolve(known)
  }
  return new Promise((resolve) => {
    const unsubscribe = subscribeToMediaArtwork(key, () => {
      const artwork = getMediaArtworkForKey(key)
      if (artwork?.canTryTvMaze) {
        return
      }
      unsubscribe()
      resolve(artwork)
    })
    requestMediaArtwork(key, request)
  })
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

const keepWithoutTvMaze = (key: string): boolean => {
  const known = getMediaArtworkForKey(key)
  if (!known?.canTryTvMaze) {
    return false
  }
  mediaArtworkResults.set(key, { ...known, canTryTvMaze: undefined })
  return true
}

const storeMediaArtwork = (
  key: string,
  request: MediaArtworkRequest,
  result: MediaArtworkResult | null
): void => {
  mediaArtworkResults.set(key, result)
  if (result?.canTryTvMaze) {
    pendingMediaArtworkRequests.set(key, { ...request, includeTvMaze: true })
    scheduleMediaArtworkFlush()
    return
  }
  writeCachedMediaArtwork(key, result)
}

const loadMediaArtworkBatch = async (
  entries: ReadonlyArray<[string, MediaArtworkRequest]>
): Promise<void> => {
  const { results } = await fetchMediaArtwork(
    entries.map(([, request]) => request)
  ).catch(() => ({ results: undefined }))
  entries.forEach(([key, request], index) => {
    const result = results?.[index] ?? null
    loadingMediaArtworkKeys.delete(key)
    if (results && !result?.failed) {
      storeMediaArtwork(key, request, result)
    } else if (!keepWithoutTvMaze(key)) {
      mediaArtworkResults.set(key, MEDIA_ARTWORK_LOOKUP_FAILED)
    }
    notifyMediaArtworkListeners(key)
  })
}

let activeBatches = 0
const waiting: Array<() => void> = []
const loadBatch = async (
  entries: ReadonlyArray<[string, MediaArtworkRequest]>
) => {
  if (
    (getReducedVisualEffectsEnabled() || prefersLessData()) &&
    activeBatches >= 2
  ) {
    await new Promise<void>((resolve) => {
      waiting.push(resolve)
    })
  }
  activeBatches += 1
  try {
    await loadMediaArtworkBatch(entries)
  } finally {
    activeBatches -= 1
    waiting.shift()?.()
  }
}
const flushPendingMediaArtwork = (): void => {
  const entries = [...pendingMediaArtworkRequests]
  pendingMediaArtworkRequests.clear()
  for (const [key] of entries) {
    loadingMediaArtworkKeys.add(key)
  }
  for (
    let start = 0;
    start < entries.length;
    start += MEDIA_ARTWORK_BATCH_SIZE
  ) {
    void loadBatch(entries.slice(start, start + MEDIA_ARTWORK_BATCH_SIZE))
  }
}
