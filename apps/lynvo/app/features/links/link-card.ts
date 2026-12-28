import type { LinkCard } from "~shared/api-contracts"
import {
  collectConfidentDescendantIdentities,
  getFolderCollectionMembers,
  getGalleryIdentity,
  getPageShowIdentity,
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

const getSeasonEpisodeIdentity = (
  label: string,
  parentFolderName?: string
): SharedSeasonIdentity | undefined => {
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
  return {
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
}

export const getSharedSeasonIdentity = (
  labels: ReadonlyArray<string>,
  parentFolderName?: string,
  pageName?: string
): SharedSeasonIdentity | undefined => {
  const mediaLabels = labels.filter((label) => !isNonMediaFilename(label))
  const episodes = mediaLabels.flatMap(
    (label) => getSeasonEpisodeIdentity(label, parentFolderName) ?? []
  )
  const [first] = episodes
  if (
    !first ||
    episodes.length !== mediaLabels.length ||
    episodes.some(({ seasonNumber }) => seasonNumber !== first.seasonNumber)
  ) {
    return undefined
  }
  const page = getPageShowIdentity(
    pageName,
    episodes.map((episode) => ({ ...episode, mediaKind: "tv" }))
  )
  if (page) {
    const { requestTitle, normalizedTitle, year, displayTitle } = page
    return {
      requestTitle,
      normalizedTitle,
      year,
      seasonNumber: first.seasonNumber,
      displayTitle,
    }
  }
  return episodes.every(
    ({ normalizedTitle }) => normalizedTitle === first.normalizedTitle
  )
    ? first
    : undefined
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

export const getItemPageShow = (
  item: LinkViewItem,
  identities: ReadonlyArray<GalleryIdentity>
): GalleryIdentity | undefined => {
  const { pageTitle } = item.metadata.source
  return (
    getPageShowIdentity(item.title?.trim(), identities) ??
    getPageShowIdentity(
      typeof pageTitle === "string" ? pageTitle : undefined,
      identities
    )
  )
}

const getGalleryItemIdentity = (
  item: LinkViewItem,
  itemLabel: string
): GalleryIdentity | undefined => {
  const extractedLinks = getLinkViewItemExtractedLinks(item)
  if (extractedLinks.length > 0) {
    const descendantIdentities =
      collectConfidentDescendantIdentities(extractedLinks)
    const identities = [...descendantIdentities.values()]
    const pageShow = getItemPageShow(item, identities)
    if (pageShow) {
      return pageShow.requireExactTitleMatch
        ? { ...pageShow, displayTitle: itemLabel }
        : pageShow
    }
    const seasons = new Set(
      identities.flatMap(({ seasonNumber }) =>
        seasonNumber === undefined ? [] : [seasonNumber]
      )
    )
    if (
      hasConflictingDescendantIdentity(descendantIdentities) ||
      seasons.size > 1
    ) {
      return undefined
    }
    const [descendantIdentity] = identities.toSorted(
      (firstIdentity, secondIdentity) =>
        Number(secondIdentity.year !== undefined) -
        Number(firstIdentity.year !== undefined)
    )
    if (descendantIdentity) {
      return withPageYear(descendantIdentity, itemLabel)
    }
  }
  return (
    getListingShowIdentity(item, itemLabel, extractedLinks) ??
    getGalleryIdentity(itemLabel)
  )
}

const withPageYear = (
  identity: GalleryIdentity,
  pageName: string
): GalleryIdentity => {
  const page = getGalleryIdentity(pageName)
  return identity.mediaKind === "movie" &&
    identity.year === undefined &&
    page?.year !== undefined &&
    page.normalizedTitle === identity.normalizedTitle
    ? {
        ...identity,
        year: page.year,
        displayTitle: `${identity.requestTitle} (${page.year})`,
      }
    : identity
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

export const LINK_CARD_REVISION = 4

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
