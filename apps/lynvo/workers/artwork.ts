import type {
  MediaArtworkRequest,
  MediaArtworkResult,
} from "@lynvo/lynvo-plugin-server/artwork-contracts"
import type { SavedArtwork } from "~shared/api-contracts"

import {
  getMediaArtworkRequest,
  getShowArtworkRequest,
} from "~/features/links/artwork-requests"
import { createLinkCard } from "~/features/links/link-card"
import type { LinkViewItem } from "~/features/links/types"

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
  item: LinkViewItem & { readonly title: string }
): MediaArtworkRequest | undefined => {
  const { title, metadata } = item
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
  const { identity } = createLinkCard(item)
  if (identity?.mediaKind === "tv") {
    return getShowArtworkRequest(identity)
  }
  const [onlyLink] = links
  if (links.length === 1 && onlyLink.mediaNodeKind === "playable") {
    return getMediaArtworkRequest(onlyLink.label, title)
  }
  return getMediaArtworkRequest(title, undefined, { isContainer: true })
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
    title: result.identity?.title,
    year: result.identity?.year,
    providerId: result.identity?.providerId,
    mediaKind: request.mediaKind,
    posterPath,
    stillPath,
    genres,
    contentRating,
    artworkSource: stillPath?.startsWith("https://") ? "tvmaze" : "tmdb",
  }
}
