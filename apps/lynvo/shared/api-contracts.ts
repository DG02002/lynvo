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
  // Picks the provider namespace for by-id lookups.
  mediaKind: optional(MediaArtworkKindSchema),
})

const MediaArtworkCandidateSchema = struct({
  providerId: numeric,
  title: text,
  year: optional(numeric),
  mediaKind: optional(MediaArtworkKindSchema),
  posterPath: optional(text),
})

// The films of a folder whose contents are all movies of several titles.
export const MEDIA_ARTWORK_COLLECTION_MEMBER_LIMIT = 20
// Each query costs one collection search and at most one collection read.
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
  // The filename's episode title. TMDB may file the episode under other numbers.
  episodeTitle: optional(nonempty),
  // Container titles should resolve only when TMDB returns the same title.
  requireExactTitleMatch: optional(flag),
  // When set, artwork resolves by immutable id; title matching is skipped.
  providerId: optional(numeric),
  // A collection request, for a folder of several films: its artwork is a TMDB
  // collection that contains every member, and `title` is only the folder's
  // label. Members are every distinct film in the folder.
  collectionMembers: optional(
    list(MediaArtworkCollectionMemberSchema).refine(
      (members) =>
        members.length >= 2 &&
        members.length <= MEDIA_ARTWORK_COLLECTION_MEMBER_LIMIT,
      "Expected 2 to 20 collection members"
    )
  ),
  // Collection names to search, in the order the client wants them tried. The
  // Worker searches at most two.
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
  // The TMDB collection a collection request resolved to; posterPath is its poster.
  collection: optional(
    struct({
      providerId: numeric,
      title: text,
    })
  ),
  episodeTitle: optional(text),
  // Canonical TMDB numbering, reported when an episode was found by its title.
  seasonNumber: optional(numeric),
  episodeNumber: optional(numeric),
  identity: optional(MediaArtworkIdentitySchema),
  candidates: optional(list(MediaArtworkCandidateSchema)),
  // Work-level genre names and content certification for detail surfaces.
  genres: optional(list(text)),
  contentRating: optional(text),
  // Transient provider failure; callers must not negative-cache it.
  failed: optional(flag),
})

export const MediaArtworkResponseSchema = struct({
  results: list(MediaArtworkResultSchema),
})

export type MediaArtworkIdentity = typeof MediaArtworkIdentitySchema.Type
export type MediaArtworkCandidate = typeof MediaArtworkCandidateSchema.Type
export type MediaArtworkCollectionMember =
  typeof MediaArtworkCollectionMemberSchema.Type

/** The optional provider id selects an immutable artwork identity. */
export type MediaArtworkRequest = typeof MediaArtworkRequestSchema.Type

/** Failed provider attempts must not be negative-cached by callers. */
export type MediaArtworkResult = typeof MediaArtworkResultSchema.Type
export type MediaArtworkResponse = typeof MediaArtworkResponseSchema.Type

export const canonicalizeMediaArtworkTitle = (title: string): string =>
  title.normalize("NFKC").trim().toLowerCase()
