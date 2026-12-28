import type { MediaArtworkRequest } from "@lynvo/lynvo-plugin-server/artwork-contracts"

import {
  getMediaArtworkRequest,
  hasEpisodeMarker,
} from "~/features/links/media-artwork"

interface GalleryItemEpisodeStillSource {
  readonly kind: "episode"
  readonly label: string
}

interface GalleryItemSeasonPosterSource {
  readonly kind: "season"
  readonly request: MediaArtworkRequest
}

export type GalleryItemArtworkSource =
  | GalleryItemEpisodeStillSource
  | GalleryItemSeasonPosterSource

export const getItemArtworkSource = (
  itemLabel: string
): GalleryItemArtworkSource | undefined => {
  if (hasEpisodeMarker(itemLabel)) {
    return { kind: "episode", label: itemLabel }
  }
  const request = getMediaArtworkRequest(itemLabel)
  return request?.mediaKind === "tv" && request.episodeNumber === undefined
    ? { kind: "season", request }
    : undefined
}
