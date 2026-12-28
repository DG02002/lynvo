import type {
  MediaArtworkRequest,
  MediaArtworkResult,
} from "@lynvo/lynvo-plugin-server/artwork-contracts"

import { canonicalizeMediaArtworkTitle } from "./api-contracts"

export const MEDIA_ARTWORK_TITLE_MATCH_VERSION = 1
export const getMediaArtworkTitleMatchCacheKeyParts = (
  request: Pick<MediaArtworkRequest, "requireExactTitleMatch">
): ReadonlyArray<string> =>
  request.requireExactTitleMatch ? ["exact-title"] : []

export const getMediaArtworkEpisodeTitleCacheKeyParts = (
  request: Pick<MediaArtworkRequest, "episodeTitle">
): ReadonlyArray<string> =>
  request.episodeTitle === undefined
    ? []
    : [`episode-title:${canonicalizeMediaArtworkTitle(request.episodeTitle)}`]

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
