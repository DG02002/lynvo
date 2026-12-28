import { MEDIA_ARTWORK_COLLECTION_MEMBER_LIMIT } from "@lynvo/lynvo-plugin-server/artwork-contracts"
import type { MediaArtworkCollectionMember } from "@lynvo/lynvo-plugin-server/artwork-contracts"

import { parseMediaFilename } from "./media-filename-parser"

export interface DescendantMediaNode {
  readonly label?: string
  readonly children?: ReadonlyArray<DescendantMediaNode>
}

export interface GalleryIdentity {
  readonly mediaKind: "movie" | "tv"
  readonly normalizedTitle: string
  readonly requestTitle: string
  readonly displayTitle: string
  readonly requireExactTitleMatch?: boolean
  readonly year?: number
  readonly seasonNumber?: number
}

interface GalleryIdentityOptions {
  readonly requireConfidentParse?: boolean
}

const ARTICLE_AFTER_AS = /\bas (?:a|an)\b/i

export const normalizeEpisodeShowTitle = (title: string): string =>
  title.replace(ARTICLE_AFTER_AS, "as")

export const getTvDisplayTitle = (
  title: string,
  year: number | undefined,
  seasonNumber: number | undefined
) => {
  const yearLabel = year === undefined ? "" : ` (${year})`
  const seasonLabel =
    seasonNumber === undefined
      ? ""
      : ` S${String(seasonNumber).padStart(2, "0")}`
  return `${title}${yearLabel}${seasonLabel}`
}

export const getGalleryIdentity = (
  label: string,
  parentFolderName?: string,
  { requireConfidentParse = false }: GalleryIdentityOptions = {}
): GalleryIdentity | undefined => {
  const candidate = parseMediaFilename(label, parentFolderName)
  if (!candidate.title || !candidate.normalizedTitle) {
    return undefined
  }
  if (requireConfidentParse && candidate.confidence !== "high") {
    return undefined
  }

  if (candidate.kind === "movie") {
    return {
      mediaKind: "movie",
      normalizedTitle: candidate.normalizedTitle,
      requestTitle: candidate.title,
      displayTitle: candidate.year
        ? `${candidate.title} (${candidate.year})`
        : candidate.title,
      year: candidate.year,
    }
  }

  if (
    candidate.kind === "episode" ||
    candidate.kind === "episode-range" ||
    candidate.kind === "season"
  ) {
    return {
      mediaKind: "tv",
      normalizedTitle: normalizeEpisodeShowTitle(candidate.normalizedTitle),
      requestTitle: candidate.title,
      displayTitle: getTvDisplayTitle(
        candidate.title,
        candidate.year,
        candidate.seasonNumber
      ),
      year: candidate.year,
      seasonNumber: candidate.seasonNumber,
    }
  }

  return undefined
}

const getGalleryIdentityKey = (identity: GalleryIdentity): string =>
  `${identity.mediaKind}:${identity.normalizedTitle}:${identity.year ?? ""}:${identity.seasonNumber ?? ""}`

export const hasConflictingDescendantIdentity = (
  identities: ReadonlyMap<string, GalleryIdentity>
): boolean => {
  const titleIdentities = new Set(
    [...identities.values()].map(
      ({ mediaKind, normalizedTitle }) => `${mediaKind}:${normalizedTitle}`
    )
  )
  const years = new Set(
    [...identities.values()].flatMap(({ year }) =>
      year === undefined ? [] : [year]
    )
  )
  return titleIdentities.size > 1 || years.size > 1
}

const getComparableShowTitle = (normalizedTitle: string): string =>
  normalizeEpisodeShowTitle(normalizedTitle).replace(/^(?:the|an|a) /, "")

const isNamedByPage = (
  page: GalleryIdentity,
  identities: ReadonlyArray<GalleryIdentity>,
  matchCount: number
): boolean => {
  if (page.year === undefined) {
    return matchCount > identities.length / 2
  }
  const titles = new Set(
    identities.map(({ normalizedTitle }) => normalizedTitle)
  )
  return (
    matchCount > 0 ||
    (titles.size > 1 && identities.every(({ mediaKind }) => mediaKind === "tv"))
  )
}

export const getPageShowIdentity = (
  pageName: string | undefined,
  identities: ReadonlyArray<GalleryIdentity>
): GalleryIdentity | undefined => {
  const page = pageName ? getGalleryIdentity(pageName) : undefined
  if (!page || identities.length === 0) {
    return undefined
  }
  const pageTitle = getComparableShowTitle(page.normalizedTitle)
  const matches = identities.filter(
    (identity) =>
      identity.mediaKind === "tv" &&
      getComparableShowTitle(identity.normalizedTitle) === pageTitle
  )
  if (!isNamedByPage(page, identities, matches.length)) {
    return undefined
  }
  const named = matches.length > 0 ? matches : identities
  const years = named.flatMap(({ year }) => (year === undefined ? [] : [year]))
  const { year: pageYear } = page
  if (pageYear !== undefined && years.some((year) => year < pageYear)) {
    return undefined
  }
  const seasons = new Set(named.map(({ seasonNumber }) => seasonNumber))
  const [onlySeason] = seasons
  const seasonNumber = seasons.size === 1 ? onlySeason : undefined
  const year = pageYear ?? (years.length > 0 ? Math.min(...years) : undefined)
  return {
    mediaKind: "tv",
    normalizedTitle:
      matches[0]?.normalizedTitle ??
      normalizeEpisodeShowTitle(page.normalizedTitle),
    requestTitle: page.requestTitle,
    displayTitle: getTvDisplayTitle(page.requestTitle, year, seasonNumber),
    ...((seasons.size > 1 || matches.length === 0) && {
      requireExactTitleMatch: true,
    }),
    year,
    seasonNumber,
  }
}

export const collectConfidentDescendantIdentities = (
  nodes: ReadonlyArray<DescendantMediaNode>,
  parentFolderName?: string
): Map<string, GalleryIdentity> => {
  const identitiesByKey = new Map<string, GalleryIdentity>()
  const visitNodes = (
    childNodes: ReadonlyArray<DescendantMediaNode>,
    childParentFolderName?: string
  ) => {
    for (const node of childNodes) {
      const nodeLabel = node.label?.trim()
      const children = node.children ?? []
      if (nodeLabel) {
        const identity = getGalleryIdentity(nodeLabel, childParentFolderName, {
          requireConfidentParse: true,
        })
        if (
          identity &&
          (identity.mediaKind === "tv" || children.length === 0)
        ) {
          identitiesByKey.set(getGalleryIdentityKey(identity), identity)
        }
      }
      if (children.length === 0) {
        continue
      }
      const childFolderName = [childParentFolderName, nodeLabel]
        .filter((value): value is string => Boolean(value))
        .join(" ")
      visitNodes(children, childFolderName)
    }
  }
  visitNodes(nodes, parentFolderName)
  return identitiesByKey
}

export const getFolderCollectionMembers = (
  extractedLinks: ReadonlyArray<DescendantMediaNode>
): ReadonlyArray<MediaArtworkCollectionMember> | undefined => {
  const identities = [
    ...collectConfidentDescendantIdentities(extractedLinks).values(),
  ]
  if (identities.some((identity) => identity.mediaKind !== "movie")) {
    return undefined
  }
  const titles = new Set(identities.map((identity) => identity.normalizedTitle))
  if (
    titles.size < 2 ||
    identities.length > MEDIA_ARTWORK_COLLECTION_MEMBER_LIMIT
  ) {
    return undefined
  }
  return identities.map((identity) => ({
    title: identity.requestTitle,
    year: identity.year,
  }))
}

export const getFolderTitleFromContents = (
  extractedLinks: ReadonlyArray<DescendantMediaNode>
): string | undefined => {
  const descendantIdentities =
    collectConfidentDescendantIdentities(extractedLinks)
  if (hasConflictingDescendantIdentity(descendantIdentities)) {
    return undefined
  }
  const identities = [...descendantIdentities.values()]
  const [identity] = identities
  if (!identity) {
    return undefined
  }
  const year = identities.find(
    (candidate) => candidate.year !== undefined
  )?.year
  const title =
    year === undefined
      ? identity.requestTitle
      : `${identity.requestTitle} (${year})`
  const seasons = new Set(identities.map((candidate) => candidate.seasonNumber))
  const [seasonNumber] = seasons
  return seasons.size === 1 && seasonNumber !== undefined
    ? `${title} S${String(seasonNumber).padStart(2, "0")}`
    : title
}
