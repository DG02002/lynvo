import { type MediaArtworkRequest } from "~shared/api-contracts"
import {
  collectConfidentDescendantIdentities,
  getFolderCollectionMembers,
  getGalleryIdentity,
  getTvDisplayTitle,
  hasConflictingDescendantIdentity,
  normalizeEpisodeShowTitle,
  type GalleryIdentity,
} from "~shared/folder-media-identity"
import {
  isNonMediaFilename,
  parseMediaFilename,
} from "~shared/media-filename-parser"

import {
  getLinkViewItemExtractedLinks,
  getLinkViewItemMetadata,
} from "../link-metadata-accessors"
import { toLinkViewModel } from "../link-view-models"
import { getSavedLinkInteractionState } from "../saved-link-interaction"
import type { ExtractedLink, LinkListItem } from "../types"
import {
  getCollectionArtworkRequest,
  isEpisodeFileListing,
  isShowSeasonListing,
} from "./media-artwork-identity"
import type { GalleryGroup } from "./media-artwork-types"

interface MutableGalleryGroup {
  key: string
  mediaKind: "movie" | "tv" | "unmatched"
  normalizedTitle?: string
  anchorYear?: number
  anchorSeason?: number
  requestTitle?: string
  requireExactTitleMatch?: boolean
  displayTitle: string
  collectionArtworkRequest?: MediaArtworkRequest
  lastAddedAt: number
  items: LinkListItem[]
}

export const getGalleryItemLabel = (item: LinkListItem): string => {
  const interactionState = getSavedLinkInteractionState(item, Date.now())
  const directLinkLabel = interactionState.directLink?.label
  if (directLinkLabel) {
    return directLinkLabel
  }
  return toLinkViewModel(item).title || new URL(item.url).hostname
}

const getTwoDigitSeasonLabel = (seasonNumber: number): string =>
  String(seasonNumber).padStart(2, "0")

// A show folder named "Title (Year)" whose season folders carry no title of
// their own. Matches the folder page's show artwork request: the whole show,
// with no season, and an exact title match.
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

// The show's season is named only when every episode file agrees on one. Files
// spanning seasons, or with no season (Episode 1.mkv), keep the whole-show poster.
const getEpisodeFileShowIdentity = (
  savedTitle: string,
  extractedLinks: readonly ExtractedLink[]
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

// Season folders and episode files with no title of their own leave the
// descendant walk empty; the saved show folder is then the only source of the
// show's identity.
const getListingShowIdentity = (
  item: LinkListItem,
  itemLabel: string,
  extractedLinks: readonly ExtractedLink[]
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
  item: LinkListItem,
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
        identities
          .map((identity) => identity.seasonNumber)
          .filter((season): season is number => season !== undefined)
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
  // Only reached when no descendant identified the item.
  return (
    getListingShowIdentity(item, itemLabel, extractedLinks) ??
    getGalleryIdentity(itemLabel)
  )
}

// The selection's title may retain an article omitted by release filenames.
// Only borrow it when the remaining title and any explicit years agree.
const withoutArticle = (title: string) => title.replace(/^(?:the|an|a) /, "")

const getMultiSeasonShowContainerIdentity = (
  identities: readonly GalleryIdentity[],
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
    identities
      .map((identity) => identity.seasonNumber)
      .filter((season): season is number => season !== undefined)
  )
  const years = new Set(
    identities
      .map((identity) => identity.year)
      .filter((year): year is number => year !== undefined)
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

// A folder of several films has no single title to group under, so it keeps a
// card of its own and asks for its franchise collection's poster.
const toUnmatchedGroup = (
  item: LinkListItem,
  label: string
): MutableGalleryGroup => {
  const collectionMembers = getFolderCollectionMembers(
    getLinkViewItemExtractedLinks(item)
  )
  return {
    key: `item:${item.id ?? item.url}`,
    mediaKind: "unmatched",
    displayTitle: label,
    collectionArtworkRequest: collectionMembers
      ? getCollectionArtworkRequest(label, collectionMembers)
      : undefined,
    lastAddedAt: item.timestamp,
    items: [item],
  }
}

const getGalleryGroupKey = (identity: GalleryIdentity): string => {
  const seasonSegment =
    identity.seasonNumber === undefined
      ? ""
      : `:S${getTwoDigitSeasonLabel(identity.seasonNumber)}`
  return `${identity.mediaKind}:${identity.normalizedTitle}:${identity.year ?? ""}${seasonSegment}`
}

const findOrAdoptYearGroup = (
  bucket: MutableGalleryGroup[],
  identity: GalleryIdentity
): MutableGalleryGroup => {
  if (identity.year === undefined) {
    const mostRecentGroup = bucket.at(-1)
    if (mostRecentGroup) {
      return mostRecentGroup
    }
  } else {
    const matchingYearGroup = bucket.find(
      (group) => group.anchorYear === identity.year
    )
    if (matchingYearGroup) {
      return matchingYearGroup
    }
    const soleUndefinedYearGroup =
      bucket.length === 1 && bucket[0]?.anchorYear === undefined
        ? bucket[0]
        : undefined
    if (soleUndefinedYearGroup) {
      soleUndefinedYearGroup.anchorYear = identity.year
      soleUndefinedYearGroup.displayTitle = identity.displayTitle
      return soleUndefinedYearGroup
    }
  }

  const createdGroup: MutableGalleryGroup = {
    key: getGalleryGroupKey(identity),
    mediaKind: identity.mediaKind,
    normalizedTitle: identity.normalizedTitle,
    anchorYear: identity.year,
    anchorSeason: identity.seasonNumber,
    requestTitle: identity.requestTitle,
    requireExactTitleMatch: identity.requireExactTitleMatch,
    displayTitle: identity.displayTitle,
    lastAddedAt: 0,
    items: [],
  }
  bucket.push(createdGroup)
  return createdGroup
}

const getGroupArtworkRequest = (
  group: MutableGalleryGroup
): MediaArtworkRequest | undefined => {
  if (group.mediaKind === "unmatched") {
    return group.collectionArtworkRequest
  }
  if (!group.requestTitle) {
    return undefined
  }
  // A stored identity is authoritative: resolve by immutable id and skip
  // title matching entirely.
  const storedArtwork = group.items.find(
    (item) => getLinkViewItemMetadata(item).artwork !== undefined
  )?.metadata.artwork
  if (storedArtwork) {
    return {
      // The stored pick's kind is authoritative: a movie id and a tv id can
      // collide numerically, so by-id lookups must not guess from the
      // filename classification.
      mediaKind: storedArtwork.mediaKind ?? group.mediaKind,
      title: storedArtwork.title,
      providerId: storedArtwork.providerId,
      year: storedArtwork.year,
    }
  }
  if (group.mediaKind === "tv") {
    const artworkRequest: MediaArtworkRequest = {
      mediaKind: "tv",
      title: group.requestTitle,
      year: group.anchorYear,
      seasonNumber: group.anchorSeason,
    }
    if (!group.requireExactTitleMatch) {
      return artworkRequest
    }
    return { ...artworkRequest, requireExactTitleMatch: true }
  }
  return {
    mediaKind: "movie",
    title: group.requestTitle,
    year: group.anchorYear,
  }
}

const toImmutableGroup = (group: MutableGalleryGroup): GalleryGroup => ({
  key: group.key,
  displayTitle: group.displayTitle,
  artworkRequest: getGroupArtworkRequest(group),
  lastAddedAt: group.lastAddedAt,
  items: group.items,
})

const sortGroups = (groups: readonly GalleryGroup[]): GalleryGroup[] =>
  groups.toSorted((firstGroup, secondGroup) => {
    if (secondGroup.lastAddedAt !== firstGroup.lastAddedAt) {
      return secondGroup.lastAddedAt - firstGroup.lastAddedAt
    }
    return firstGroup.displayTitle.localeCompare(secondGroup.displayTitle)
  })

export const getSharedSeasonIdentity = (
  labels: readonly string[],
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

export const getGalleryGroups = (
  items: readonly LinkListItem[]
): readonly GalleryGroup[] => {
  const titleBuckets = new Map<string, MutableGalleryGroup[]>()
  const unmatchedGroups: MutableGalleryGroup[] = []
  const sortedItems = items.toSorted(
    (firstItem, secondItem) => secondItem.timestamp - firstItem.timestamp
  )

  for (const item of sortedItems) {
    const itemLabel = getGalleryItemLabel(item)
    const identity = getGalleryItemIdentity(item, itemLabel)

    if (!identity) {
      unmatchedGroups.push(toUnmatchedGroup(item, itemLabel))
      continue
    }

    const bucketKey = `${identity.mediaKind}:${identity.normalizedTitle}:${identity.seasonNumber ?? ""}`
    const bucket = titleBuckets.get(bucketKey) ?? []
    const targetGroup = findOrAdoptYearGroup(bucket, identity)
    if (
      identity.mediaKind === "tv" &&
      normalizeEpisodeShowTitle(identity.requestTitle) !==
        identity.requestTitle &&
      normalizeEpisodeShowTitle(targetGroup.requestTitle ?? "") ===
        (targetGroup.requestTitle ?? "")
    ) {
      targetGroup.requestTitle = identity.requestTitle
      targetGroup.displayTitle = getTvDisplayTitle(
        identity.requestTitle,
        targetGroup.anchorYear,
        targetGroup.anchorSeason
      )
    }
    targetGroup.items.push(item)
    targetGroup.lastAddedAt = Math.max(targetGroup.lastAddedAt, item.timestamp)
    titleBuckets.set(bucketKey, bucket)
  }

  return sortGroups([
    ...[...titleBuckets.values()].flat().map(toImmutableGroup),
    ...unmatchedGroups.map(toImmutableGroup),
  ])
}
