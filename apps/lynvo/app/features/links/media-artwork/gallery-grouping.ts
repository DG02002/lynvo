import type { MediaArtworkRequest } from "@lynvo/lynvo-plugin-server/artwork-contracts"
import type { LinkCard } from "~shared/api-contracts"
import {
  getTvDisplayTitle,
  normalizeEpisodeShowTitle,
} from "~shared/folder-media-identity"
import type { GalleryIdentity } from "~shared/folder-media-identity"

import { createLinkCard, getGalleryItemLabel } from "../link-card"
import { getLinkViewItemMetadata } from "../link-metadata-accessors"
import type { LinkListItem } from "../types"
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
  items: Array<LinkListItem>
}

const getTwoDigitSeasonLabel = (seasonNumber: number): string =>
  String(seasonNumber).padStart(2, "0")

const toUnmatchedGroup = (
  item: LinkListItem,
  collection: MediaArtworkRequest | undefined
): MutableGalleryGroup => ({
  key: `item:${item.id ?? item.url}`,
  mediaKind: "unmatched",
  displayTitle: getGalleryItemLabel(item),
  collectionArtworkRequest: collection,
  lastAddedAt: item.timestamp,
  items: [item],
})

const getGalleryGroupKey = (identity: GalleryIdentity): string => {
  const seasonSegment =
    identity.seasonNumber === undefined
      ? ""
      : `:S${getTwoDigitSeasonLabel(identity.seasonNumber)}`
  return `${identity.mediaKind}:${identity.normalizedTitle}${seasonSegment}`
}

const nameGroups = (
  bucket: ReadonlyArray<MutableGalleryGroup>,
  bucketKey: string,
  oldestGroup: MutableGalleryGroup
): void => {
  for (const group of bucket) {
    group.key =
      group === oldestGroup
        ? bucketKey
        : `${bucketKey}:${group.anchorYear ?? ""}`
  }
}

const findOrAdoptYearGroup = (
  bucket: Array<MutableGalleryGroup>,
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
  const storedArtwork = group.items.find(
    (item) => getLinkViewItemMetadata(item).artwork !== undefined
  )?.metadata.artwork
  if (storedArtwork) {
    return {
      mediaKind: storedArtwork.mediaKind ?? group.mediaKind,
      title: storedArtwork.title,
      providerId: storedArtwork.providerId,
      year: storedArtwork.year,
      seasonNumber: group.anchorSeason,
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

const getNamesakes = (
  groups: ReadonlyArray<MutableGalleryGroup>
): ReadonlySet<string> => {
  const years = new Map<string, number>()
  const namesakes = new Set<string>()
  for (const { mediaKind, normalizedTitle, anchorYear } of groups) {
    if (mediaKind !== "tv" || !normalizedTitle || anchorYear === undefined) {
      continue
    }
    const knownYear = years.get(normalizedTitle)
    if (knownYear !== undefined && knownYear !== anchorYear) {
      namesakes.add(normalizedTitle)
    }
    years.set(normalizedTitle, anchorYear)
  }
  return namesakes
}

const getShowGroupTitle = (
  { mediaKind, requestTitle, normalizedTitle, ...group }: MutableGalleryGroup,
  namesakes: ReadonlySet<string>
): Pick<GalleryGroup, "displayTitle" | "show"> => {
  if (mediaKind !== "tv" || !requestTitle) {
    return { displayTitle: group.displayTitle }
  }
  const show = {
    seasonNumber: group.anchorSeason,
    ...(normalizedTitle &&
      namesakes.has(normalizedTitle) && { year: group.anchorYear }),
  }
  return {
    displayTitle: getTvDisplayTitle(requestTitle, show.seasonNumber, show.year),
    show,
  }
}

const toImmutableGroup = (
  group: MutableGalleryGroup,
  namesakes: ReadonlySet<string>
): GalleryGroup => ({
  key: group.key,
  ...getShowGroupTitle(group, namesakes),
  artworkRequest: getGroupArtworkRequest(group),
  lastAddedAt: group.lastAddedAt,
  items: group.items,
})

const sortGroups = (groups: ReadonlyArray<GalleryGroup>): Array<GalleryGroup> =>
  groups.toSorted((firstGroup, secondGroup) => {
    if (secondGroup.lastAddedAt !== firstGroup.lastAddedAt) {
      return secondGroup.lastAddedAt - firstGroup.lastAddedAt
    }
    return firstGroup.displayTitle.localeCompare(secondGroup.displayTitle)
  })

const previousGroups = new WeakMap<LinkListItem, GalleryGroup>()
const reuseGroup = (group: GalleryGroup) => {
  const [first] = group.items
  if (!first) {
    return group
  }
  const previous = previousGroups.get(first)
  if (
    previous &&
    previous.key === group.key &&
    previous.displayTitle === group.displayTitle &&
    previous.lastAddedAt === group.lastAddedAt &&
    previous.items.length === group.items.length &&
    group.items.every((item, index) => previous.items[index] === item) &&
    JSON.stringify([previous.show, previous.artworkRequest]) ===
      JSON.stringify([group.show, group.artworkRequest])
  ) {
    return previous
  }
  previousGroups.set(first, group)
  return group
}
const localCards = new WeakMap<LinkListItem, LinkCard>()

const readCard = (item: LinkListItem): LinkCard => {
  const known = item.card ?? localCards.get(item)
  if (known) {
    return known
  }
  const card = createLinkCard(item)
  localCards.set(item, card)
  return card
}

export const getGalleryGroups = (
  items: ReadonlyArray<LinkListItem>
): ReadonlyArray<GalleryGroup> => {
  const titleBuckets = new Map<string, Array<MutableGalleryGroup>>()
  const unmatchedGroups: Array<MutableGalleryGroup> = []
  const sortedItems = items.toSorted(
    (firstItem, secondItem) => secondItem.timestamp - firstItem.timestamp
  )

  for (const item of sortedItems) {
    const { identity, collection } = readCard(item)

    if (!identity) {
      unmatchedGroups.push(toUnmatchedGroup(item, collection))
      continue
    }

    const bucketKey = getGalleryGroupKey(identity)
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
    }
    targetGroup.items.push(item)
    targetGroup.lastAddedAt = Math.max(targetGroup.lastAddedAt, item.timestamp)
    titleBuckets.set(bucketKey, bucket)
    nameGroups(bucket, bucketKey, targetGroup)
  }

  const groups = [...[...titleBuckets.values()].flat(), ...unmatchedGroups]
  const namesakes = getNamesakes(groups)
  return sortGroups(
    groups.map((group) => reuseGroup(toImmutableGroup(group, namesakes)))
  )
}
