import type { LinkCard } from "~shared/api-contracts"
import {
  collectConfidentDescendantIdentities,
  getFolderCollectionMembers,
  getGalleryIdentity,
  getTvDisplayTitle,
  hasConflictingDescendantIdentity,
  normalizeEpisodeShowTitle,
} from "~shared/folder-media-identity"
import type { GalleryIdentity } from "~shared/folder-media-identity"
import {
  isNonMediaFilename,
  parseMediaFilename,
} from "~shared/media-filename-parser"

import { getLinkViewItemExtractedLinks } from "./link-metadata-accessors"
import {
  getCollectionArtworkRequest,
  isEpisodeFileListing,
  isShowSeasonListing,
} from "./media-artwork/media-artwork-identity"
import { getDirectLink } from "./media-node-interaction"
import type { ExtractedLink, LinkViewItem } from "./types"

export const getGalleryItemLabel = (item: LinkViewItem): string =>
  getDirectLink(getLinkViewItemExtractedLinks(item))?.label ||
  item.title ||
  new URL(item.url).hostname

export const getSharedSeasonIdentity = (
  labels: ReadonlyArray<string>,
  parentFolderName?: string,
  savedTitle?: string
): SharedSeasonIdentity | undefined => {
  const mediaLabels = labels.filter((label) => !isNonMediaFilename(label))
  if (mediaLabels.length === 0) {
    return undefined
  }

  let sharedIdentity: SharedSeasonIdentity | undefined
  for (const label of mediaLabels) {
    const candidate = parseMediaFilename(label, parentFolderName)
    const isEpisode =
      candidate.kind === "episode" || candidate.kind === "episode-range"
    if (
      !isEpisode ||
      !candidate.title ||
      !candidate.normalizedTitle ||
      candidate.seasonNumber === undefined
    ) {
      return undefined
    }
    if (sharedIdentity === undefined) {
      sharedIdentity = {
        requestTitle: candidate.title,
        normalizedTitle: normalizeEpisodeShowTitle(candidate.normalizedTitle),
        year: candidate.year,
        seasonNumber: candidate.seasonNumber,
        displayTitle: getTvDisplayTitle(
          candidate.title,
          candidate.year,
          candidate.seasonNumber
        ),
      }
      continue
    }
    if (
      normalizeEpisodeShowTitle(candidate.normalizedTitle) !==
        sharedIdentity.normalizedTitle ||
      candidate.seasonNumber !== sharedIdentity.seasonNumber
    ) {
      return undefined
    }
  }
  if (!sharedIdentity) {
    return undefined
  }
  const reconciled = reconcileSavedTitle(
    { ...sharedIdentity, mediaKind: "tv" },
    savedTitle
  )
  return {
    ...sharedIdentity,
    requestTitle: reconciled.requestTitle,
    year: reconciled.year,
    displayTitle: reconciled.displayTitle,
  }
}

const getShowFolderIdentity = (
  folderLabel: string
): GalleryIdentity | undefined => {
  const identity = getGalleryIdentity(folderLabel)
  if (identity?.mediaKind !== "movie") {
    return undefined
  }
  return {
    mediaKind: "tv",
    normalizedTitle: normalizeEpisodeShowTitle(identity.normalizedTitle),
    requestTitle: identity.requestTitle,
    displayTitle: getTvDisplayTitle(
      identity.requestTitle,
      identity.year,
      undefined
    ),
    requireExactTitleMatch: true,
    year: identity.year,
  }
}

const getEpisodeFileShowIdentity = (
  savedTitle: string,
  extractedLinks: ReadonlyArray<ExtractedLink>
): GalleryIdentity | undefined => {
  const identity = getShowFolderIdentity(savedTitle)
  if (!identity) {
    return undefined
  }
  const seasonNumber = getSharedSeasonIdentity(
    extractedLinks.map((link) => link.label),
    savedTitle,
    savedTitle
  )?.seasonNumber
  return seasonNumber === undefined
    ? identity
    : {
        ...identity,
        seasonNumber,
        displayTitle: getTvDisplayTitle(
          identity.requestTitle,
          identity.year,
          seasonNumber
        ),
      }
}

const getListingShowIdentity = (
  item: LinkViewItem,
  itemLabel: string,
  extractedLinks: ReadonlyArray<ExtractedLink>
): GalleryIdentity | undefined => {
  const savedTitle = item.title?.trim() || itemLabel
  if (isShowSeasonListing(savedTitle, extractedLinks)) {
    return getShowFolderIdentity(savedTitle)
  }
  if (isEpisodeFileListing(savedTitle, extractedLinks)) {
    return getEpisodeFileShowIdentity(savedTitle, extractedLinks)
  }
  return undefined
}

const getGalleryItemIdentity = (
  item: LinkViewItem,
  itemLabel: string
): GalleryIdentity | undefined => {
  const extractedLinks = getLinkViewItemExtractedLinks(item)
  if (extractedLinks.length > 0) {
    const descendantIdentities =
      collectConfidentDescendantIdentities(extractedLinks)
    if (hasConflictingDescendantIdentity(descendantIdentities)) {
      return undefined
    }
    const identities = [...descendantIdentities.values()]
    if (identities.length > 1) {
      const savedTitle = item.title?.trim() || itemLabel
      const showContainerIdentity = getMultiSeasonShowContainerIdentity(
        identities,
        savedTitle,
        itemLabel
      )
      if (showContainerIdentity) {
        return showContainerIdentity
      }

      const seasons = new Set(
        identities.flatMap(({ seasonNumber }) =>
          seasonNumber === undefined ? [] : [seasonNumber]
        )
      )
      if (seasons.size > 1) {
        return undefined
      }
    }
    const [descendantIdentity] = identities.toSorted(
      (firstIdentity, secondIdentity) =>
        Number(secondIdentity.year !== undefined) -
        Number(firstIdentity.year !== undefined)
    )
    if (descendantIdentity) {
      const savedTitle =
        descendantIdentity.mediaKind === "tv"
          ? item.title?.trim() || itemLabel
          : itemLabel
      return reconcileSavedTitle(descendantIdentity, savedTitle)
    }
  }
  return (
    getListingShowIdentity(item, itemLabel, extractedLinks) ??
    getGalleryIdentity(itemLabel)
  )
}

const withoutArticle = (title: string) => title.replace(/^(?:the|an|a) /, "")

const getMultiSeasonShowContainerIdentity = (
  identities: ReadonlyArray<GalleryIdentity>,
  savedTitle: string,
  displayTitle: string
): GalleryIdentity | undefined => {
  const [firstIdentity] = identities
  if (
    !firstIdentity ||
    firstIdentity.mediaKind !== "tv" ||
    identities.some(
      (identity) =>
        identity.mediaKind !== "tv" ||
        identity.normalizedTitle !== firstIdentity.normalizedTitle
    )
  ) {
    return undefined
  }

  const seasons = new Set(
    identities.flatMap(({ seasonNumber }) =>
      seasonNumber === undefined ? [] : [seasonNumber]
    )
  )
  const years = new Set(
    identities.flatMap(({ year }) => (year === undefined ? [] : [year]))
  )
  const savedIdentity = getGalleryIdentity(savedTitle)
  if (
    seasons.size < 2 ||
    years.size > 1 ||
    !savedIdentity ||
    withoutArticle(normalizeEpisodeShowTitle(savedIdentity.normalizedTitle)) !==
      withoutArticle(firstIdentity.normalizedTitle) ||
    (savedIdentity.year !== undefined &&
      [...years].some((year) => year !== savedIdentity.year))
  ) {
    return undefined
  }

  const year = savedIdentity.year ?? [...years][0]
  return {
    mediaKind: "tv",
    normalizedTitle: firstIdentity.normalizedTitle,
    requestTitle: savedIdentity.requestTitle,
    displayTitle,
    requireExactTitleMatch: true,
    year,
  }
}

const reconcileSavedTitle = (
  identity: GalleryIdentity,
  savedTitle?: string
): GalleryIdentity => {
  const saved = savedTitle ? getGalleryIdentity(savedTitle) : undefined
  if (!saved) {
    return identity
  }

  if (identity.mediaKind === "movie") {
    if (
      identity.year !== undefined ||
      saved.year === undefined ||
      saved.normalizedTitle !== identity.normalizedTitle
    ) {
      return identity
    }
    return {
      ...identity,
      year: saved.year,
      displayTitle: `${identity.requestTitle} (${saved.year})`,
    }
  }

  if (
    withoutArticle(normalizeEpisodeShowTitle(saved.normalizedTitle)) !==
      withoutArticle(identity.normalizedTitle) ||
    (saved.year !== undefined &&
      identity.year !== undefined &&
      saved.year !== identity.year)
  ) {
    return identity
  }

  const year = identity.year ?? saved.year
  return {
    ...identity,
    requestTitle: saved.requestTitle,
    year,
    displayTitle:
      identity.mediaKind === "tv"
        ? getTvDisplayTitle(saved.requestTitle, year, identity.seasonNumber)
        : `${saved.requestTitle}${year === undefined ? "" : ` (${year})`}`,
  }
}

export const getSingleMovieIdentity = (
  item: LinkViewItem
): GalleryIdentity | undefined => {
  const identity = getGalleryItemIdentity(item, getGalleryItemLabel(item))
  if (identity?.mediaKind !== "movie") {
    return undefined
  }
  const isNamedByFiles =
    collectConfidentDescendantIdentities(getLinkViewItemExtractedLinks(item))
      .size > 0
  return isNamedByFiles || identity.year !== undefined ? identity : undefined
}

export const LINK_CARD_REVISION = 1

export const createLinkCard = (item: LinkViewItem): LinkCard => {
  const label = getGalleryItemLabel(item)
  const extractedLinks = getLinkViewItemExtractedLinks(item)
  const fileCount = extractedLinks.length
  const identity = getGalleryItemIdentity(item, label)
  if (identity) {
    return { fileCount, identity }
  }
  const members = getFolderCollectionMembers(extractedLinks)
  return {
    fileCount,
    collection: members && getCollectionArtworkRequest(label, members),
  }
}
