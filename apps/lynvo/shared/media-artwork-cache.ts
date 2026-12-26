import { canonicalizeMediaArtworkTitle } from "./api-contracts"
import type { MediaArtworkRequest, MediaArtworkResult } from "./api-contracts"

// Increment when title matching changes so unresolved TMDB candidates retry once.
export const MEDIA_ARTWORK_TITLE_MATCH_VERSION = 1
export const MEDIA_ARTWORK_TITLE_MATCH_VERSION_HEADER =
  "x-lynvo-artwork-title-match-version"

export const getMediaArtworkTitleMatchCacheKeyParts = (
  request: Pick<MediaArtworkRequest, "requireExactTitleMatch">
): ReadonlyArray<string> =>
  request.requireExactTitleMatch ? ["exact-title"] : []

// Only requests that carry a filename episode title get a key part, so the
// keys of title-less requests stay as they were.
export const getMediaArtworkEpisodeTitleCacheKeyParts = (
  request: Pick<MediaArtworkRequest, "episodeTitle">
): ReadonlyArray<string> =>
  request.episodeTitle === undefined
    ? []
    : [`episode-title:${canonicalizeMediaArtworkTitle(request.episodeTitle)}`]

// A collection result depends on every member (verification checks them all)
// and on the queries that find the collection, so both are key identity. The
// members are sorted: folder order does not change the answer. Title-only
// requests get no key part, keeping their keys unchanged.
export const getMediaArtworkCollectionCacheKeyParts = (
  request: Pick<MediaArtworkRequest, "collectionMembers" | "collectionQueries">
): ReadonlyArray<string> =>
  request.collectionMembers === undefined
    ? []
    : [
        `collection:${JSON.stringify([
          request.collectionMembers
            .map((member) => [
              canonicalizeMediaArtworkTitle(member.title),
              member.year ?? null,
            ])
            .toSorted((first, second) =>
              JSON.stringify(first).localeCompare(JSON.stringify(second))
            ),
          request.collectionQueries ?? [],
        ])}`,
      ]

export const isUnresolvedMediaArtworkResult = (
  result: MediaArtworkResult | null | undefined
): boolean =>
  Boolean(result?.candidates?.length && !result.posterPath && !result.stillPath)

export const isCurrentMediaArtworkTitleMatchVersion = (
  value: number | string | null | undefined
): boolean => String(value) === String(MEDIA_ARTWORK_TITLE_MATCH_VERSION)
