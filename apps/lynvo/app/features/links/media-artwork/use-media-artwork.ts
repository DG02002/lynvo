import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react"
import type {
  MediaArtworkRequest,
  MediaArtworkResult,
} from "~shared/api-contracts"

import {
  getMediaArtworkKey,
  getMediaArtworkSnapshotForKey,
  MEDIA_ARTWORK_LOOKUP_FAILED,
  requestMediaArtwork,
  subscribeToMediaArtwork,
} from "./media-artwork-client"
import type { MediaArtworkSnapshot } from "./media-artwork-client"

export interface MediaArtworkLookup {
  // Undefined while the lookup is pending; null when the lookup settled with
  // no artwork.
  readonly artwork: MediaArtworkResult | null | undefined
  readonly isFailed: boolean
}

// The server has no browser cache; hydration starts empty and React re-renders
// with the cached artwork before the first paint.
const getServerMediaArtworkSnapshot = (): undefined => undefined

export const useMediaArtworkLookup = (
  request: MediaArtworkRequest | undefined
): MediaArtworkLookup => {
  const requestKey = useMemo(
    () => (request ? getMediaArtworkKey(request) : undefined),
    [request]
  )

  useEffect(() => {
    if (!request || !requestKey) {
      return
    }
    requestMediaArtwork(requestKey, request)
  }, [request, requestKey])

  const subscribe = useCallback(
    (listener: () => void) =>
      requestKey
        ? subscribeToMediaArtwork(requestKey, listener)
        : () => undefined,
    [requestKey]
  )
  const getSnapshot = useCallback(
    (): MediaArtworkSnapshot =>
      requestKey ? getMediaArtworkSnapshotForKey(requestKey) : undefined,
    [requestKey]
  )
  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerMediaArtworkSnapshot
  )

  const isFailed = snapshot === MEDIA_ARTWORK_LOOKUP_FAILED
  return { artwork: isFailed ? undefined : snapshot, isFailed }
}

export const useMediaArtwork = (
  request: MediaArtworkRequest | undefined
): MediaArtworkResult | undefined =>
  useMediaArtworkLookup(request).artwork ?? undefined
