import {
  getMediaNodeInteractionState,
  isMirrorResolvableMediaNode,
} from "./media-node-interaction"
import type { ExtractedLink } from "./types"

interface MediaSortEntry {
  readonly label: string
  readonly isFolder: boolean
  readonly isFile?: boolean
  readonly sizeBytes: number
  readonly seasonNumber?: number
  readonly episodeNumber?: number
}

interface MediaSortKey extends MediaSortEntry {
  readonly resolutionHeight?: number
  readonly folderOrder?: number
}

const BYTES_PER_KIBIBYTE = 1024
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
  const unitExponent = SIZE_UNITS.indexOf(match[2].toUpperCase())
  return Number(match[1]) * BYTES_PER_KIBIBYTE ** unitExponent
}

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

const SEASON_LABEL_PATTERN =
  /\bseason\s*(\d{1,3})\b|\bS(\d{1,3})(?:\s*E(\d{1,4}))?\b/i
const EPISODES_PER_SEASON = 10_000

const getFolderOrder = (label: string): number | undefined => {
  const match = SEASON_LABEL_PATTERN.exec(label)
  if (!match) {
    return undefined
  }
  const [, writtenSeason, shortSeason, episode = "0"] = match
  return (
    Number(writtenSeason ?? shortSeason) * EPISODES_PER_SEASON + Number(episode)
  )
}

const toSortKey = (entry: MediaSortEntry): MediaSortKey => {
  if (!entry.isFolder) {
    return entry
  }
  const folderOrder = getFolderOrder(entry.label)
  return entry.isFile && folderOrder !== undefined
    ? entry
    : {
        ...entry,
        folderOrder,
        resolutionHeight: getResolutionHeight(entry.label),
      }
}

const toSortKeys = (
  entries: ReadonlyArray<MediaSortEntry>
): ReadonlyArray<MediaSortKey> => {
  const keys = entries.map(toSortKey)
  const folderOrders = new Set(
    keys.flatMap(({ folderOrder }) => folderOrder ?? [])
  )
  return folderOrders.size > 1
    ? keys
    : keys.map(({ folderOrder: _sharedOrder, ...key }) => key)
}

const compareFolderKeys = (first: MediaSortKey, second: MediaSortKey) => {
  const firstOrder = first.folderOrder ?? Number.MAX_SAFE_INTEGER
  const secondOrder = second.folderOrder ?? Number.MAX_SAFE_INTEGER
  if (firstOrder !== secondOrder) {
    return firstOrder - secondOrder
  }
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

export const sortMediaEntries = <T>(
  entries: ReadonlyArray<T>,
  toEntry: (entry: T) => MediaSortEntry
): Array<T> => {
  const keys = toSortKeys(entries.map(toEntry))
  return entries
    .map((entry, index) => ({ entry, key: keys[index] }))
    .toSorted((first, second) => compareSortKeys(first.key, second.key))
    .map(({ entry }) => entry)
}

const getLeafSizeBytes = (link: ExtractedLink): number => {
  const children = link.children ?? []
  const ownBytes = parseSizeBytes(link.size)
  if (children.length === 0 || ownBytes > 0) {
    return ownBytes
  }
  if (isMirrorResolvableMediaNode(link)) {
    return Math.max(...children.map(getLeafSizeBytes))
  }
  return children.reduce(
    (totalBytes, child) => totalBytes + getLeafSizeBytes(child),
    0
  )
}

const toExtractedLinkSortEntry = (link: ExtractedLink): MediaSortEntry => ({
  label: link.label,
  isFolder: getMediaNodeInteractionState(link).isFolder,
  isFile: isMirrorResolvableMediaNode(link),
  sizeBytes: getLeafSizeBytes(link),
})

export const sortMediaNodes = (
  links: ReadonlyArray<ExtractedLink>
): Array<ExtractedLink> => sortMediaEntries(links, toExtractedLinkSortEntry)
