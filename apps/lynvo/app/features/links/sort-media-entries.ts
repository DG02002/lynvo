import { getMediaNodeInteractionState } from "./media-node-interaction"
import type { ExtractedLink } from "./types"

// Display-time ordering for listed Media Nodes. Callers sort a copy of the
// snapshot they render; saved data and server order are never changed.
//
// Within one sibling list: folders first, then files. Files and ordinary
// folders are natural A-Z. Folders whose label carries a resolution token
// (except season folders) rank by resolution, highest first, then by total
// size, largest first, then by natural label. Folders without a token follow
// the quality folders.

interface MediaSortEntry {
  readonly label: string
  readonly isFolder: boolean
  readonly sizeBytes: number
  readonly seasonNumber?: number
  readonly episodeNumber?: number
}

interface MediaSortKey extends MediaSortEntry {
  readonly resolutionHeight?: number
}

const BYTES_PER_KIBIBYTE = 1024
// Matches formatFileSize in the Plugin Server: 1024-based units.
const SIZE_PATTERN = /^\s*(\d+(?:\.\d+)?)\s*(B|KB|MB|GB|TB)\s*$/i
const SIZE_UNITS = ["B", "KB", "MB", "GB", "TB"]

const MIN_RESOLUTION_HEIGHT = 144
const MAX_RESOLUTION_HEIGHT = 4320
const NAMED_RESOLUTION_HEIGHTS: ReadonlyArray<
  readonly [pattern: RegExp, height: number]
> = [
  [/\b8k\b/i, 4320],
  [/\b5k\b/i, 2880],
  [/\b4k\b|\buhd\b/i, 2160],
  [/\b2k\b/i, 1440],
]
const PIXEL_HEIGHT_PATTERN = /\b(\d{3,4})[pi]\b/gi
const WIDTH_HEIGHT_PATTERN = /\b\d{3,4}\s*x\s*(\d{3,4})\b/gi

// Numeric collation: "Episode 2" < "Episode 10", "S02E01" < "S02E10".
const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
})

const compareNaturalLabels = (first: string, second: string): number =>
  naturalCollator.compare(first, second)

const parseSizeBytes = (size: string | undefined): number => {
  const match = size === undefined ? null : SIZE_PATTERN.exec(size)
  if (!match) {
    return 0
  }
  const unitExponent = SIZE_UNITS.findIndex(
    (unit) => unit === match[2]?.toUpperCase()
  )
  return Number(match[1]) * BYTES_PER_KIBIBYTE ** unitExponent
}

// The highest plausible height named by the label: "4K", "UHD", "2160p",
// or "1920x1080". Labels without one have no resolution.
const getResolutionHeight = (label: string): number | undefined => {
  const heights = NAMED_RESOLUTION_HEIGHTS.flatMap(([pattern, height]) =>
    pattern.test(label) ? [height] : []
  )
  for (const match of label.matchAll(PIXEL_HEIGHT_PATTERN)) {
    heights.push(Number(match[1]))
  }
  for (const match of label.matchAll(WIDTH_HEIGHT_PATTERN)) {
    heights.push(Number(match[1]))
  }
  const plausibleHeights = heights.filter(
    (height) =>
      height >= MIN_RESOLUTION_HEIGHT && height <= MAX_RESOLUTION_HEIGHT
  )
  return plausibleHeights.length > 0 ? Math.max(...plausibleHeights) : undefined
}

// Season folders keep natural order even when their label also names a
// resolution ("Season 1 1080p"): their sibling order is the season order. The
// media parser is not used here because it reads a season-only label such as
// "Season 2 720p" as untitled, not as a season.
const SEASON_LABEL_PATTERN =
  /\bseason\s*\d{1,3}\b|\bS\d{1,3}(?:\s*E\d{1,4})?\b/i

const toSortKey = (entry: MediaSortEntry): MediaSortKey => ({
  ...entry,
  resolutionHeight:
    entry.isFolder && !SEASON_LABEL_PATTERN.test(entry.label)
      ? getResolutionHeight(entry.label)
      : undefined,
})

const compareFolderKeys = (first: MediaSortKey, second: MediaSortKey) => {
  const firstHeight = first.resolutionHeight
  const secondHeight = second.resolutionHeight
  if (firstHeight !== undefined && secondHeight !== undefined) {
    if (firstHeight !== secondHeight) {
      return secondHeight - firstHeight
    }
    if (first.sizeBytes !== second.sizeBytes) {
      return second.sizeBytes - first.sizeBytes
    }
  } else if (firstHeight !== undefined) {
    return -1
  } else if (secondHeight !== undefined) {
    return 1
  }
  return compareNaturalLabels(first.label, second.label)
}

const compareSortKeys = (first: MediaSortKey, second: MediaSortKey): number => {
  if (first.isFolder !== second.isFolder) {
    return first.isFolder ? -1 : 1
  }
  if (first.isFolder) {
    return compareFolderKeys(first, second)
  }
  const firstHasEpisode =
    first.seasonNumber !== undefined && first.episodeNumber !== undefined
  const secondHasEpisode =
    second.seasonNumber !== undefined && second.episodeNumber !== undefined
  if (firstHasEpisode && secondHasEpisode) {
    const seasonDifference =
      (first.seasonNumber ?? 0) - (second.seasonNumber ?? 0)
    if (seasonDifference !== 0) {
      return seasonDifference
    }
    const episodeDifference =
      (first.episodeNumber ?? 0) - (second.episodeNumber ?? 0)
    if (episodeDifference !== 0) {
      return episodeDifference
    }
  } else if (firstHasEpisode !== secondHasEpisode) {
    return firstHasEpisode ? -1 : 1
  }
  return compareNaturalLabels(first.label, second.label)
}

/**
 * Sorts a sibling list for display. Returns a new array; the input is not
 * changed. Equal entries keep their input order.
 */
export const sortMediaEntries = <T>(
  entries: readonly T[],
  toEntry: (entry: T) => MediaSortEntry
): T[] =>
  entries
    .map((entry) => ({ entry, key: toSortKey(toEntry(entry)) }))
    .toSorted((first, second) => compareSortKeys(first.key, second.key))
    .map(({ entry }) => entry)

// A folder's size is the sum of the leaf nodes beneath it.
const getLeafSizeBytes = (link: ExtractedLink): number => {
  const children = link.children ?? []
  if (children.length === 0) {
    return parseSizeBytes(link.size)
  }
  return children.reduce(
    (totalBytes, child) => totalBytes + getLeafSizeBytes(child),
    0
  )
}

const toExtractedLinkSortEntry = (link: ExtractedLink): MediaSortEntry => ({
  label: link.label,
  isFolder: getMediaNodeInteractionState(link).isFolder,
  sizeBytes: getLeafSizeBytes(link),
})

/** Sorts sibling Media Nodes for every listing that shows them. */
export const sortMediaNodes = (
  links: readonly ExtractedLink[]
): ExtractedLink[] => sortMediaEntries(links, toExtractedLinkSortEntry)
