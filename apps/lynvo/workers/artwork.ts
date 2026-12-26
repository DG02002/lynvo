import type {
  MediaArtworkRequest,
  MediaArtworkResult,
  SavedArtwork,
} from "~shared/api-contracts"

import {
  getMediaArtworkRequest,
  getShowFolderArtworkRequest,
  isShowSeasonListing,
} from "~/features/links/artwork-requests"
import type { LinkMetadata } from "~/features/links/types"

import { lookupArtwork } from "./artwork/lookup"
import type { MediaArtworkLookupOutcome } from "./artwork/lookup"
import type { ArtworkReader } from "./artwork/reader"
import { createTmdbAdapter } from "./artwork/tmdb"
import { findTvMazeStill } from "./artwork/tvmaze"

export const READS_PER_TITLE = 20

const limitReads = (read: ArtworkReader): ArtworkReader => {
  let remaining = READS_PER_TITLE
  return async (path, schema) => {
    if (remaining === 0) {
      return {
        kind: "failure",
        failureKind: "permanent",
        message: "This title needs too many artwork requests",
      }
    }
    remaining -= 1
    return await read(path, schema)
  }
}

const toResult = (outcome: MediaArtworkLookupOutcome): MediaArtworkResult => {
  if (outcome.status === "resolved") {
    return outcome.result
  }
  return outcome.status === "failed"
    ? { failed: true }
    : { candidates: outcome.candidates ? [...outcome.candidates] : undefined }
}

const addMissingStill = async (
  read: ArtworkReader,
  request: MediaArtworkRequest,
  result: MediaArtworkResult
): Promise<MediaArtworkResult> => {
  const showId = result.identity?.providerId
  const episodeNumber = result.episodeNumber ?? request.episodeNumber
  if (!showId || episodeNumber === undefined || result.stillPath) {
    return result
  }
  const stillPath = await findTvMazeStill(read, {
    showId,
    seasonNumber: result.seasonNumber ?? request.seasonNumber ?? 1,
    episodeNumber,
  })
  return stillPath ? { ...result, stillPath } : result
}

export const findArtwork = async (
  reader: ArtworkReader,
  request: MediaArtworkRequest
): Promise<MediaArtworkResult> => {
  const read = limitReads(reader)
  try {
    const outcome = await lookupArtwork(createTmdbAdapter(read), request)
    return await addMissingStill(read, request, toResult(outcome))
  } catch {
    return { failed: true }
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
