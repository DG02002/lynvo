import { Schema } from "effect"

const SavedLinkApiRecordSchema = Schema.Struct({
  id: Schema.String,
  url: Schema.String,
  title: Schema.NullOr(Schema.String),
  metaJson: Schema.String,
  createdAt: Schema.Number,
  updatedAt: Schema.Number,
  extractionState: Schema.optional(
    Schema.Literals(["queued", "running", "complete", "failed"])
  ),
  extractionError: Schema.optional(Schema.NullOr(Schema.String)),
})

export const SavedLinkListResponseSchema = Schema.Struct({
  links: Schema.Array(SavedLinkApiRecordSchema),
})

// Each id binds two D1 parameters in the owned-row delete, and D1 allows 100
// bound parameters per statement.
export const SAVED_LINK_BULK_DELETE_LIMIT = 50

export const DeleteSavedLinksByIdsPayloadSchema = Schema.Struct({
  operationId: Schema.NonEmptyString,
  ids: Schema.Array(Schema.NonEmptyString).pipe(
    Schema.check(Schema.isMinLength(1)),
    Schema.check(Schema.isMaxLength(SAVED_LINK_BULK_DELETE_LIMIT))
  ),
})

export const DeleteSavedLinksByIdsResponseSchema = Schema.Struct({
  success: Schema.Boolean,
  replayed: Schema.Boolean,
  deletedLinks: Schema.Number,
  dataVersion: Schema.Number,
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

const MediaArtworkKindSchema = Schema.Literals(["movie", "tv"])

const MediaArtworkIdentitySchema = Schema.Struct({
  providerId: Schema.Number,
  title: Schema.String,
  year: Schema.optional(Schema.Number),
  // Picks the provider namespace for by-id lookups.
  mediaKind: Schema.optional(MediaArtworkKindSchema),
})

const MediaArtworkCandidateSchema = Schema.Struct({
  providerId: Schema.Number,
  title: Schema.String,
  year: Schema.optional(Schema.Number),
  mediaKind: Schema.optional(MediaArtworkKindSchema),
  posterPath: Schema.optional(Schema.String),
})

// The films of a folder whose contents are all movies of several titles.
export const MEDIA_ARTWORK_COLLECTION_MEMBER_LIMIT = 20
// Each query costs one collection search and at most one collection read.
export const MEDIA_ARTWORK_COLLECTION_QUERY_LIMIT = 2

const MediaArtworkCollectionMemberSchema = Schema.Struct({
  title: Schema.NonEmptyString,
  year: Schema.optional(Schema.Number),
})

export const MediaArtworkRequestSchema = Schema.Struct({
  title: Schema.NonEmptyString,
  mediaKind: Schema.optional(MediaArtworkKindSchema),
  year: Schema.optional(Schema.Number),
  seasonNumber: Schema.optional(Schema.Number),
  episodeNumber: Schema.optional(Schema.Number),
  // The filename's episode title. TMDB may file the episode under other numbers.
  episodeTitle: Schema.optional(Schema.NonEmptyString),
  // Container titles should resolve only when TMDB returns the same title.
  requireExactTitleMatch: Schema.optional(Schema.Boolean),
  // When set, artwork resolves by immutable id; title matching is skipped.
  providerId: Schema.optional(Schema.Number),
  // A collection request, for a folder of several films: its artwork is a TMDB
  // collection that contains every member, and `title` is only the folder's
  // label. Members are every distinct film in the folder.
  collectionMembers: Schema.optional(
    Schema.Array(MediaArtworkCollectionMemberSchema).pipe(
      Schema.check(Schema.isMinLength(2)),
      Schema.check(Schema.isMaxLength(MEDIA_ARTWORK_COLLECTION_MEMBER_LIMIT))
    )
  ),
  // Collection names to search, in the order the client wants them tried. The
  // Worker searches at most two.
  collectionQueries: Schema.optional(
    Schema.Array(Schema.NonEmptyString).pipe(
      Schema.check(Schema.isMaxLength(MEDIA_ARTWORK_COLLECTION_QUERY_LIMIT))
    )
  ),
})

const MediaArtworkResultSchema = Schema.Struct({
  posterPath: Schema.optional(Schema.String),
  stillPath: Schema.optional(Schema.String),
  // The TMDB collection a collection request resolved to; posterPath is its poster.
  collection: Schema.optional(
    Schema.Struct({
      providerId: Schema.Number,
      title: Schema.String,
    })
  ),
  episodeTitle: Schema.optional(Schema.String),
  // Canonical TMDB numbering, reported when an episode was found by its title.
  seasonNumber: Schema.optional(Schema.Number),
  episodeNumber: Schema.optional(Schema.Number),
  identity: Schema.optional(MediaArtworkIdentitySchema),
  candidates: Schema.optional(Schema.Array(MediaArtworkCandidateSchema)),
  // Work-level genre names and content certification for detail surfaces.
  genres: Schema.optional(Schema.Array(Schema.String)),
  contentRating: Schema.optional(Schema.String),
  // Transient provider failure; callers must not negative-cache it.
  failed: Schema.optional(Schema.Boolean),
})

export const MediaArtworkResponseSchema = Schema.Struct({
  results: Schema.Array(MediaArtworkResultSchema),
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
