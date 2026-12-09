import {
  MEDIA_ARTWORK_COLLECTION_MEMBER_LIMIT,
  type MediaArtworkCollectionMember,
} from "./api-contracts"
import { parseMediaFilename } from "./media-filename-parser"

export interface DescendantMediaNode {
  readonly label?: string
  readonly children?: readonly DescendantMediaNode[]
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
    [...identities.values()]
      .map((identity) => identity.year)
      .filter((year): year is number => year !== undefined)
  )
  return titleIdentities.size > 1 || years.size > 1
}

// Every confidently parsed descendant, in listing order. Callers decide what a
// conflict means: a wrapper may only borrow an identity when all descendants
// agree, while a folder of several films of one franchise is a collection.
export const collectConfidentDescendantIdentities = (
  nodes: readonly DescendantMediaNode[],
  parentFolderName?: string
): Map<string, GalleryIdentity> => {
  const identitiesByKey = new Map<string, GalleryIdentity>()
  const visitNodes = (
    childNodes: readonly DescendantMediaNode[],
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

// A folder whose confidently parsed contents are all movies of two or more
// titles is a franchise collection candidate. Every distinct film is a member:
// the Worker verifies each one, so a folder cut short could hide a stray film.
// A folder too large for one request is therefore not a candidate.
export const getFolderCollectionMembers = (
  extractedLinks: readonly DescendantMediaNode[]
): readonly MediaArtworkCollectionMember[] | undefined => {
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

// Names a folder Saved link after the show or movie its confidently parsed
// contents agree on. The season is left out because one folder can span
// several seasons; the year is kept when the contents state one.
export const getFolderTitleFromContents = (
  extractedLinks: readonly DescendantMediaNode[]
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
