import type {
  MediaArtworkRequest,
  MediaArtworkResult,
} from "@lynvo/lynvo-plugin-server/artwork-contracts"
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react"

import {
  getMediaArtworkKey,
  getMediaArtworkSnapshotForKey,
  MEDIA_ARTWORK_LOOKUP_FAILED,
  requestMediaArtwork,
  subscribeToMediaArtwork,
} from "./media-artwork-client"
import type { MediaArtworkSnapshot } from "./media-artwork-client"
import { isArtworkCertain, pickSavedArtwork } from "./media-artwork-identity"
import type { EpisodeArtwork } from "./media-artwork-identity"

export interface MediaArtworkLookup {
  readonly artwork: MediaArtworkResult | undefined
  readonly imagePath: string | undefined
  readonly imageType: "poster" | "still"
  readonly isPending: boolean
}
const getServerMediaArtworkSnapshot = (): undefined => undefined

const isSavedArtworkComplete = (
  request: MediaArtworkRequest | undefined,
  savedArtwork: MediaArtworkResult | undefined
): boolean =>
  savedArtwork !== undefined &&
  (request?.mediaKind !== "tv" || savedArtwork.identity !== undefined)

const chooseArtwork = (
  request: MediaArtworkRequest | undefined,
  snapshot: MediaArtworkSnapshot,
  savedArtwork: MediaArtworkResult | undefined
): MediaArtworkResult | undefined =>
  isSavedArtworkComplete(request, savedArtwork) ||
  snapshot === MEDIA_ARTWORK_LOOKUP_FAILED
    ? savedArtwork
    : (snapshot ?? savedArtwork)

export const getKnownMediaArtwork = (
  request: MediaArtworkRequest | undefined,
  saved?: EpisodeArtwork
): MediaArtworkResult | undefined => {
  const snapshot =
    request && getMediaArtworkSnapshotForKey(getMediaArtworkKey(request))
  return chooseArtwork(request, snapshot, pickSavedArtwork(request, saved))
}

export const useMediaArtworkLookup = (
  request: MediaArtworkRequest | undefined,
  saved?: EpisodeArtwork
): MediaArtworkLookup => {
  const requestKey = useMemo(
    () => (request ? getMediaArtworkKey(request) : undefined),
    [request]
  )

  const savedArtwork = pickSavedArtwork(request, saved)
  const hasSavedArtwork = isSavedArtworkComplete(request, savedArtwork)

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

  const artwork = chooseArtwork(request, snapshot, savedArtwork)
  const isWaitingForStill = artwork?.canTryTvMaze === true
  return {
    artwork,
    imagePath: isWaitingForStill
      ? undefined
      : (artwork?.stillPath ?? artwork?.posterPath),
    imageType: artwork?.stillPath ? "still" : "poster",
    isPending:
      isWaitingForStill ||
      (request !== undefined && !artwork && snapshot === undefined),
  }
}

export const useCanChangeArtwork = (
  request: MediaArtworkRequest | undefined,
  saved?: EpisodeArtwork
): boolean => {
  const { artwork, isPending } = useMediaArtworkLookup(request, saved)
  return !isPending && !isArtworkCertain(request, artwork)
}
