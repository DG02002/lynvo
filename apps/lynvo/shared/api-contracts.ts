import {
  choices,
  flag,
  list,
  nonempty,
  nullable,
  numeric,
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

const savedArtworkSchema = struct({
  providerId: optional(numeric),
  mediaKind: optional(choices(["movie", "tv"])),
  posterPath: optional(text),
  stillPath: optional(text),
  backdropPath: optional(text),
  genres: optional(list(text)),
  contentRating: optional(text),
  artworkSource: choices(["tmdb", "tvmaze", "none"]),
})

export type SavedArtwork = typeof savedArtworkSchema.Type

export const SavedLinkApiRecordSchema = struct({
  id: text,
  url: text,
  title: nullable(text),
  metaJson: text,
  createdAt: numeric,
  updatedAt: numeric,
  extractionState: optional(
    choices(["queued", "running", "complete", "failed"])
  ),
  extractionError: optional(nullable(text)),
  artwork: optional(savedArtworkSchema),
})

export const SavedLinkListResponseSchema = struct({
  links: list(SavedLinkApiRecordSchema),
})

export const SAVED_LINK_BULK_DELETE_LIMIT = 50

export const DeleteSavedLinksByIdsPayloadSchema = struct({
  operationId: nonempty,
  ids: list(nonempty).refine(
    (ids) => ids.length > 0 && ids.length <= SAVED_LINK_BULK_DELETE_LIMIT,
    "Select between 1 and 50 links"
  ),
})

export const DeleteSavedLinksByIdsResponseSchema = struct({
  success: flag,
  replayed: flag,
  deletedLinks: numeric,
  dataVersion: numeric,
})

export type DeleteSavedLinksByIdsPayload =
  typeof DeleteSavedLinksByIdsPayloadSchema.Type
export type DeleteSavedLinksByIdsResponse =
  typeof DeleteSavedLinksByIdsResponseSchema.Type

export type SavedLinkApiRecord = typeof SavedLinkApiRecordSchema.Type
type SavedLinkListResponseBody = typeof SavedLinkListResponseSchema.Type
export type SavedLinkListResponse = SavedLinkListResponseBody & {
  readonly dataVersion: number
}

const MediaArtworkKindSchema = choices(["movie", "tv"])

const MediaArtworkIdentitySchema = struct({
  providerId: numeric,
  title: text,
  year: optional(numeric),
  mediaKind: optional(MediaArtworkKindSchema),
})

const MediaArtworkCandidateSchema = struct({
  providerId: numeric,
  title: text,
  year: optional(numeric),
  mediaKind: optional(MediaArtworkKindSchema),
  posterPath: optional(text),
})

export const MEDIA_ARTWORK_COLLECTION_MEMBER_LIMIT = 20
export const MEDIA_ARTWORK_COLLECTION_QUERY_LIMIT = 2

const MediaArtworkCollectionMemberSchema = struct({
  title: nonempty,
  year: optional(numeric),
})

export const MediaArtworkRequestSchema = struct({
  title: nonempty,
  mediaKind: optional(MediaArtworkKindSchema),
  year: optional(numeric),
  seasonNumber: optional(numeric),
  episodeNumber: optional(numeric),
  episodeTitle: optional(nonempty),
  requireExactTitleMatch: optional(flag),
  providerId: optional(numeric),
  collectionMembers: optional(
    list(MediaArtworkCollectionMemberSchema).refine(
      (members) =>
        members.length >= 2 &&
        members.length <= MEDIA_ARTWORK_COLLECTION_MEMBER_LIMIT,
      "Expected 2 to 20 collection members"
    )
  ),
  collectionQueries: optional(
    list(nonempty).refine(
      (queries) => queries.length <= MEDIA_ARTWORK_COLLECTION_QUERY_LIMIT,
      "Expected at most 2 collection queries"
    )
  ),
})

export const MediaArtworkResultSchema = struct({
  posterPath: optional(text),
  stillPath: optional(text),
  collection: optional(
    struct({
      providerId: numeric,
      title: text,
    })
  ),
  episodeTitle: optional(text),
  seasonNumber: optional(numeric),
  episodeNumber: optional(numeric),
  identity: optional(MediaArtworkIdentitySchema),
  candidates: optional(list(MediaArtworkCandidateSchema)),
  genres: optional(list(text)),
  contentRating: optional(text),
  failed: optional(flag),
})

export const MediaArtworkResponseSchema = struct({
  results: list(MediaArtworkResultSchema),
})

export type MediaArtworkIdentity = typeof MediaArtworkIdentitySchema.Type
export type MediaArtworkCandidate = typeof MediaArtworkCandidateSchema.Type
export type MediaArtworkCollectionMember =
  typeof MediaArtworkCollectionMemberSchema.Type

export type MediaArtworkRequest = typeof MediaArtworkRequestSchema.Type

export type MediaArtworkResult = typeof MediaArtworkResultSchema.Type
export type MediaArtworkResponse = typeof MediaArtworkResponseSchema.Type

export const canonicalizeMediaArtworkTitle = (title: string): string =>
  title.normalize("NFKC").trim().toLowerCase()
