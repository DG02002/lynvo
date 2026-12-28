import type {
  MediaArtworkRequest,
  MediaArtworkResult,
} from "@lynvo/lynvo-plugin-server/artwork-contracts"
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react"
import type { SavedArtwork } from "~shared/api-contracts"

import {
  getMediaArtworkKey,
  getMediaArtworkSnapshotForKey,
  MEDIA_ARTWORK_LOOKUP_FAILED,
  requestMediaArtwork,
  subscribeToMediaArtwork,
} from "./media-artwork-client"
import type { MediaArtworkSnapshot } from "./media-artwork-client"
import { isArtworkCertain } from "./media-artwork-identity"

export interface MediaArtworkLookup {
  readonly artwork: MediaArtworkResult | undefined
  readonly imagePath: string | undefined
  readonly imageType: "poster" | "still"
  readonly isPending: boolean
}
const getServerMediaArtworkSnapshot = (): undefined => undefined

const pickSavedArtwork = (
  request: MediaArtworkRequest | undefined,
  saved: SavedArtwork | undefined
): MediaArtworkResult | undefined => {
  if (
    !request ||
    !saved?.posterPath ||
    request.collectionMembers !== undefined ||
    (request.providerId !== undefined &&
      request.providerId !== saved.providerId)
  ) {
    return undefined
  }
  const {
    title,
    year,
    providerId,
    posterPath,
    stillPath,
    genres,
    contentRating,
  } = saved
  return {
    ...(title &&
      providerId !== undefined && { identity: { title, year, providerId } }),
    posterPath,
    genres,
    contentRating,
    ...(request.episodeNumber !== undefined && { stillPath }),
  }
}

export const useMediaArtworkLookup = (
  request: MediaArtworkRequest | undefined,
  saved?: SavedArtwork
): MediaArtworkLookup => {
  const requestKey = useMemo(
    () => (request ? getMediaArtworkKey(request) : undefined),
    [request]
  )

  const savedArtwork = pickSavedArtwork(request, saved)
  const hasSavedArtwork =
    savedArtwork !== undefined &&
    (request?.mediaKind !== "tv" || savedArtwork.identity !== undefined)

  useEffect(() => {
    if (request && requestKey && !hasSavedArtwork) {
      requestMediaArtwork(requestKey, request)
    }
  }, [hasSavedArtwork, request, requestKey])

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
  const artwork = (isFailed ? undefined : snapshot) ?? savedArtwork
  return {
    artwork,
    imagePath: artwork?.stillPath ?? artwork?.posterPath,
    imageType: artwork?.stillPath ? "still" : "poster",
    isPending: request !== undefined && !artwork && snapshot === undefined,
  }
}

export const useCanChangeArtwork = (
  request: MediaArtworkRequest | undefined,
  saved?: SavedArtwork
): boolean => {
  const { artwork, isPending } = useMediaArtworkLookup(request, saved)
  return !isPending && !isArtworkCertain(request, artwork)
}
