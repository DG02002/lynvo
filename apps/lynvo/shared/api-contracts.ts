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

export const canonicalizeMediaArtworkTitle = (title: string): string =>
  title.normalize("NFKC").trim().toLowerCase()
