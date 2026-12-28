import type { MediaArtworkRequest, MediaArtworkResult } from "./contracts"
import { lookupArtwork } from "./lookup"
import type { MediaArtworkLookupOutcome } from "./lookup"
import type { ArtworkReader } from "./reader"
import { createTmdbAdapter } from "./tmdb"
import { findTvMazeStill } from "./tvmaze"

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
  if (
    request.mediaKind === "movie" ||
    !showId ||
    episodeNumber === undefined ||
    result.episodeTitle === undefined ||
    result.stillPath
  ) {
    return result
  }
  if (!request.includeTvMaze) {
    return { ...result, canTryTvMaze: true }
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
