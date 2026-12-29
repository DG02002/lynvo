import type {
  MediaArtworkCollectionMember,
  MediaArtworkRequest,
  MediaArtworkResult,
} from "@lynvo/lynvo-plugin-server/artwork-contracts"
import { normalizeMediaTitle } from "@lynvo/lynvo-plugin-server/media-title"
import type { SavedArtwork } from "~shared/api-contracts"
import { getTvDisplayTitle } from "~shared/folder-media-identity"
import type { GalleryIdentity } from "~shared/folder-media-identity"
import {
  getMediaFilenameMatchingText,
  isNonMediaFilename,
  parseMediaFilename,
} from "~shared/media-filename-parser"

import { getMediaNodeInteractionState } from "../media-node-interaction"
import { getReleaseFolderName, splitFolderAudio } from "../release-folder-name"
import type { ExtractedLink } from "../types"
import { getCollectionSearchQueries } from "./collection-search-queries"
import type { ShowLabel } from "./media-artwork-types"

export interface ListedShow {
  readonly title?: string
  readonly year?: number
  readonly providerId?: number
  readonly knownShowId?: number
  readonly savedArtwork?: SavedArtwork
}

export interface EpisodeArtwork extends SavedArtwork {
  readonly episodeTitle?: string
}

interface MediaArtworkRequestOptions {
  readonly isContainer?: boolean
  readonly show?: ListedShow
}

const getTwoDigitLabel = (value: number): string =>
  String(value).padStart(2, "0")

export const getMediaArtworkRequest = (
  label: string,
  parentFolderName?: string,
  options: MediaArtworkRequestOptions = {}
): MediaArtworkRequest | undefined => {
  const candidate = parseMediaFilename(label, parentFolderName)
  if (!candidate.title) {
    return undefined
  }

  if (candidate.kind === "movie") {
    if (options.isContainer && candidate.year === undefined) {
      return undefined
    }
    return {
      mediaKind: "movie",
      title: candidate.title,
      year: candidate.year,
    }
  }

  if (candidate.kind === "season" && candidate.seasonNumber !== undefined) {
    return {
      mediaKind: "tv",
      title: candidate.title,
      year: candidate.year,
      seasonNumber: candidate.seasonNumber,
    }
  }

  if (
    (candidate.kind === "episode" || candidate.kind === "episode-range") &&
    candidate.episodeNumber !== undefined
  ) {
    const { show } = options
    return {
      mediaKind: "tv",
      title: show?.title ?? candidate.title,
      year: show?.year ?? candidate.year,
      seasonNumber: candidate.seasonNumber,
      episodeNumber: candidate.episodeNumber,
      episodeTitle: candidate.episodeTitle,
      providerId: show?.providerId,
      knownShowId: show?.knownShowId,
    }
  }

  return undefined
}

const YEAR_SUFFIX_PATTERN = /(?: \(\d{4}\))?$/

const getLetters = (title: string): string =>
  title.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, "")

const withProviderSpelling = (title: string, providerTitle: string): string => {
  const yearSuffix = YEAR_SUFFIX_PATTERN.exec(title)?.[0] ?? ""
  return getLetters(title.replace(YEAR_SUFFIX_PATTERN, "")) ===
    getLetters(providerTitle)
    ? `${providerTitle}${yearSuffix}`
    : title
}

export const getArtworkTitle = (
  title: string,
  artwork: MediaArtworkResult | undefined,
  show?: ShowLabel
): string => {
  if (artwork?.collection) {
    return artwork.collection.title
  }
  if (!artwork?.identity) {
    return title
  }
  return show
    ? getTvDisplayTitle(artwork.identity.title, show.seasonNumber, show.year)
    : withProviderSpelling(title, artwork.identity.title)
}

const NAME_PUNCTUATION = String.raw`[\s\-–:()\[\]._|]*`
const SEASON_NAME_PATTERN = /\b(?:season\s*|s)0*(\d{1,3})\b/i

const createShowNamePattern = (title: string): RegExp | undefined => {
  const words = title.match(/[\p{L}\p{N}]+/gu)
  if (!words) {
    return undefined
  }
  const start =
    words.length > 1
      ? ""
      : String.raw`(?:(?<![\p{L}\p{N}])|(?<=remux|blu-?ray|web-?dl|web-?rip))`
  const name = words.join(String.raw`[^\p{L}\p{N}]*`)
  const end = String.raw`(?![\p{L}\p{N}])`
  const year = String.raw`(?:(?:19|20)\d{2}\b)?`
  return new RegExp(
    `${NAME_PUNCTUATION}${start}${name}${end}${NAME_PUNCTUATION}${year}${NAME_PUNCTUATION}`,
    "giu"
  )
}

export const getShowFolderName = (
  label: string,
  showTitles: ReadonlyArray<string>,
  parentLabels: ReadonlyArray<string>
): string => {
  const { name: releaseName, audio } = splitFolderAudio(label)
  const parentSeason = SEASON_NAME_PATTERN.exec(parentLabels.join(" "))?.[1]
  const withoutShow = showTitles.reduce((name, title) => {
    const pattern = createShowNamePattern(title)
    return pattern ? name.replaceAll(pattern, " ") : name
  }, releaseName)
  const withoutSeason = parentSeason
    ? withoutShow.replaceAll(
        new RegExp(String.raw`\b(?:season\s*|s)0*${parentSeason}\b`, "gi"),
        " "
      )
    : withoutShow
  const words = withoutSeason.split(/\s+/).filter(Boolean)
  const folderName = getReleaseFolderName(
    words.filter((word, index) => word !== words[index - 1]).join(" ") ||
      releaseName
  )
  return audio ? `${folderName} · ${audio}` : folderName
}

const isYearPlausible = (
  { year, seasonNumber = 1 }: MediaArtworkRequest,
  foundYear: number | undefined
): boolean =>
  year === undefined ||
  foundYear === undefined ||
  year === foundYear ||
  (seasonNumber > 1 && year > foundYear)

export const isArtworkCertain = (
  request: MediaArtworkRequest | undefined,
  artwork: MediaArtworkResult | undefined
): boolean => {
  if (!request || !(artwork?.posterPath ?? artwork?.stillPath)) {
    return false
  }
  if (artwork?.collection) {
    return true
  }
  const wasChosenByHand = request.providerId !== undefined
  const isMovieWithoutYear =
    request.mediaKind !== "tv" && request.year === undefined
  if (wasChosenByHand || isMovieWithoutYear) {
    return false
  }
  const found = artwork?.identity
  return (
    !found ||
    (isYearPlausible(request, found.year) &&
      normalizeMediaTitle(found.title) === normalizeMediaTitle(request.title))
  )
}

export const pickSavedArtwork = (
  request: MediaArtworkRequest | undefined,
  saved: EpisodeArtwork | undefined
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
    episodeTitle,
    genres,
    contentRating,
  } = saved
  return {
    ...(title &&
      providerId !== undefined && { identity: { title, year, providerId } }),
    posterPath,
    genres,
    contentRating,
    ...(request.episodeNumber !== undefined && { stillPath, episodeTitle }),
  }
}

export const toListedShow = (
  request: MediaArtworkRequest | undefined,
  artwork: MediaArtworkResult | undefined,
  saved?: SavedArtwork
): ListedShow | undefined => {
  if (request?.mediaKind !== "tv") {
    return undefined
  }
  const { title, year, providerId } = request
  const knownShowId = isArtworkCertain(request, artwork)
    ? artwork?.identity?.providerId
    : undefined
  const showId = providerId ?? knownShowId
  return {
    title,
    year,
    providerId,
    knownShowId,
    savedArtwork:
      showId !== undefined && saved?.providerId === showId ? saved : undefined,
  }
}

export const getEpisodeKey = ({
  seasonNumber,
  episodeNumber,
}: MediaArtworkRequest): string =>
  `${seasonNumber ?? ""}:${episodeNumber ?? ""}`

export const getSavedEpisodeArtwork = (
  show: ListedShow | undefined,
  request: MediaArtworkRequest | undefined
): EpisodeArtwork | undefined => {
  const saved = show?.savedArtwork
  const episode = request && saved?.episodes?.[getEpisodeKey(request)]
  return saved && episode?.stillPath
    ? { ...saved, stillPath: episode.stillPath, episodeTitle: episode.title }
    : undefined
}

export const getShowArtworkRequest = ({
  requestTitle,
  year,
  seasonNumber,
  requireExactTitleMatch,
}: GalleryIdentity): MediaArtworkRequest => ({
  mediaKind: "tv",
  title: requestTitle,
  year,
  seasonNumber,
  ...(requireExactTitleMatch && { requireExactTitleMatch }),
})

export const getListingContextName = (
  pageName: string,
  folderLabels: ReadonlyArray<string>,
  labels: ReadonlyArray<string>
): string | undefined => {
  const folderName = folderLabels.join(" ") || undefined
  const isNamed = labels.every(
    (label) =>
      isNonMediaFilename(label) || parseMediaFilename(label, folderName).title
  )
  return isNamed ? folderName : [pageName, ...folderLabels].join(" ")
}

export const getShowFolderArtworkRequest = (
  folderLabel: string
): MediaArtworkRequest | undefined => {
  const candidate = parseMediaFilename(folderLabel)
  if (candidate.kind !== "movie" || !candidate.title) {
    return undefined
  }

  return {
    mediaKind: "tv",
    title: candidate.title,
    year: candidate.year,
    requireExactTitleMatch: true,
  }
}

export const isShowSeasonListing = (
  folderLabel: string,
  links: ReadonlyArray<ExtractedLink>
): boolean => {
  let hasSeasonFolder = false
  for (const link of links) {
    if (!getMediaNodeInteractionState(link).isFolder) {
      if (!isNonMediaFilename(link.label)) {
        return false
      }
      continue
    }

    const artworkRequest = getMediaArtworkRequest(link.label, folderLabel)
    if (
      artworkRequest?.mediaKind === "tv" &&
      artworkRequest.seasonNumber !== undefined
    ) {
      hasSeasonFolder = true
    }
  }
  return hasSeasonFolder
}

export const getCollectionArtworkRequest = (
  folderLabel: string,
  collectionMembers: ReadonlyArray<MediaArtworkCollectionMember>
): MediaArtworkRequest | undefined => {
  const collectionQueries = getCollectionSearchQueries(
    folderLabel,
    collectionMembers
  )
  return folderLabel.trim() === "" ||
    collectionMembers.length < 2 ||
    collectionQueries.length === 0
    ? undefined
    : {
        title: folderLabel,
        collectionMembers: [...collectionMembers],
        collectionQueries: [...collectionQueries],
      }
}

export const hasEpisodeMarker = (
  label: string,
  parentFolderName?: string
): boolean => {
  const candidate = parseMediaFilename(label, parentFolderName)
  return candidate.kind === "episode" || candidate.kind === "episode-range"
}

const getEpisodeOnlyListingLabel = (
  labels: ReadonlyArray<string>,
  parentFolderName?: string
): string | undefined => {
  const mediaLabels = labels.filter((label) => !isNonMediaFilename(label))
  return mediaLabels.length > 0 &&
    mediaLabels.every((label) => hasEpisodeMarker(label, parentFolderName))
    ? mediaLabels[0]
    : undefined
}

export const isEpisodeOnlyListing = (
  labels: ReadonlyArray<string>,
  parentFolderName?: string
): boolean => getEpisodeOnlyListingLabel(labels, parentFolderName) !== undefined

export const getEpisodeListingLabels = (
  links: ReadonlyArray<ExtractedLink>,
  parentFolderName?: string
): Array<string> =>
  links.flatMap((link) =>
    !getMediaNodeInteractionState(link).isFolder ||
    hasEpisodeMarker(link.label, parentFolderName)
      ? [link.label]
      : []
  )

export const isEpisodeFileListing = (
  folderLabel: string,
  links: ReadonlyArray<ExtractedLink>
): boolean =>
  !links.some((link) => getMediaNodeInteractionState(link).isFolder) &&
  isEpisodeOnlyListing(
    links.map((link) => link.label),
    folderLabel
  )

export const getMediaDisplayTitle = (
  label: string,
  parentFolderName?: string
): string | undefined => {
  const candidate = parseMediaFilename(label, parentFolderName)
  if (!candidate.title) {
    return undefined
  }

  if (candidate.kind === "movie") {
    const titleWordCount = candidate.title.split(" ").filter(Boolean).length
    const labelWordCount = getMediaFilenameMatchingText(label)
      .split(" ")
      .filter(Boolean).length
    const isTrustworthyTitle =
      candidate.year !== undefined ||
      titleWordCount >= 2 ||
      titleWordCount >= labelWordCount
    if (!isTrustworthyTitle) {
      return undefined
    }
    return candidate.year
      ? `${candidate.title} (${candidate.year})`
      : candidate.title
  }

  if (candidate.kind === "episode" && candidate.episodeNumber !== undefined) {
    if (candidate.seasonNumber === undefined) {
      return `${candidate.title} Ep${getTwoDigitLabel(candidate.episodeNumber)}`
    }
    return `${candidate.title} S${getTwoDigitLabel(candidate.seasonNumber)}E${getTwoDigitLabel(candidate.episodeNumber)}`
  }

  if (
    candidate.kind === "episode-range" &&
    candidate.seasonNumber !== undefined &&
    candidate.episodeNumber !== undefined
  ) {
    return `${candidate.title} S${getTwoDigitLabel(candidate.seasonNumber)}E${getTwoDigitLabel(candidate.episodeNumber)}-E${getTwoDigitLabel(candidate.episodeEnd ?? candidate.episodeNumber)}`
  }

  if (candidate.kind === "season" && candidate.seasonNumber !== undefined) {
    return `${candidate.title} Season ${candidate.seasonNumber}`
  }

  return undefined
}

export const getMediaEpisodeDisplayTitle = (
  label: string,
  episodeTitle?: string,
  parentFolderName?: string
): string => {
  const fallbackTitle = getMediaDisplayTitle(label, parentFolderName) ?? label
  const candidate = parseMediaFilename(label, parentFolderName)
  const displayTitle =
    episodeTitle?.trim() || candidate.episodeTitle || fallbackTitle
  const { episodeNumber } = candidate
  return episodeNumber === undefined
    ? displayTitle
    : `${episodeNumber}. ${displayTitle}`
}
