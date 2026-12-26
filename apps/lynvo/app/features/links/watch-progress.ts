import { getMediaArtworkRequest } from "./media-artwork"

export interface WatchableEntry {
  readonly key: string
  readonly label: string
  readonly isWatched: boolean
}

export interface WatchProgress {
  readonly watchedCount: number
  readonly totalCount: number
  readonly next: WatchableEntry | undefined
}

export const getWatchProgress = (
  entries: ReadonlyArray<WatchableEntry>
): WatchProgress => {
  const lastWatchedIndex = entries.findLastIndex((entry) => entry.isWatched)
  return {
    watchedCount: entries.filter((entry) => entry.isWatched).length,
    totalCount: entries.length,
    next:
      entries.slice(lastWatchedIndex + 1).find((entry) => !entry.isWatched) ??
      entries.find((entry) => !entry.isWatched),
  }
}

const padNumber = (value: number): string => String(value).padStart(2, "0")

export const getEpisodeCode = (
  label: string,
  parentFolderName?: string
): string | undefined => {
  const request = getMediaArtworkRequest(label, parentFolderName)
  if (request?.episodeNumber === undefined) {
    return undefined
  }
  const season =
    request.seasonNumber === undefined
      ? ""
      : `S${padNumber(request.seasonNumber)}`
  return `${season}E${padNumber(request.episodeNumber)}`
}
