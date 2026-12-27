import type {
  MediaArtworkRequest,
  MediaArtworkResult,
} from "@lynvo/lynvo-plugin-server/artwork-contracts"
import type { SavedArtwork } from "~shared/api-contracts"

import {
  getMediaArtworkRequest,
  getShowFolderArtworkRequest,
  isShowSeasonListing,
} from "~/features/links/artwork-requests"
import type { LinkMetadata } from "~/features/links/types"

import { getManagedPluginServer } from "./managed-plugin-server"

export const findArtwork = async (
  env: Pick<Env, "LYNVO_PLUGIN_SERVER">,
  requests: ReadonlyArray<MediaArtworkRequest>
): Promise<ReadonlyArray<MediaArtworkResult>> => {
  try {
    return await getManagedPluginServer(env).findArtwork(requests)
  } catch {
    return requests.map(() => ({ failed: true }))
  }
}

export const createLinkArtworkRequest = (
  title: string,
  metadata: LinkMetadata
): MediaArtworkRequest | undefined => {
  const links = metadata.extraction.extractedLinks
  const { artwork } = metadata
  if (artwork) {
    return {
      mediaKind: artwork.mediaKind ?? "tv",
      title: artwork.title,
      providerId: artwork.providerId,
      year: artwork.year,
    }
  }
  const [onlyLink] = links
  if (links.length === 1 && onlyLink.mediaNodeKind === "playable") {
    return getMediaArtworkRequest(onlyLink.label, title)
  }
  return isShowSeasonListing(title, links)
    ? getShowFolderArtworkRequest(title)
    : getMediaArtworkRequest(title, undefined, { isContainer: true })
}

export const toSavedArtwork = (
  request: MediaArtworkRequest,
  result: MediaArtworkResult
): SavedArtwork | undefined => {
  if (result.failed) {
    return undefined
  }
  const { posterPath, stillPath, genres, contentRating } = result
  if (!posterPath && !stillPath) {
    return { artworkSource: "none" }
  }
  return {
    providerId: result.identity?.providerId,
    mediaKind: request.mediaKind,
    posterPath,
    stillPath,
    genres,
    contentRating,
    artworkSource: stillPath?.startsWith("https://") ? "tvmaze" : "tmdb",
  }
}
