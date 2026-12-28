import {
  choices,
  flag,
  integer,
  list,
  nonempty,
  nullable,
  numeric,
  optional,
  record,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import type { Decoder } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { MediaArtworkRequestSchema } from "@lynvo/lynvo-plugin-server/artwork-contracts"

import { extractedLinkSchema } from "./extracted-link"
import type { GalleryIdentity } from "./folder-media-identity"

const savedEpisodeSchema = struct({
  title: optional(text),
  stillPath: optional(text),
})

export type SavedEpisodes = Readonly<
  Record<string, typeof savedEpisodeSchema.Type>
>

const savedArtworkSchema = struct({
  title: optional(text),
  year: optional(numeric),
  providerId: optional(numeric),
  mediaKind: optional(choices(["movie", "tv"])),
  posterPath: optional(text),
  stillPath: optional(text),
  backdropPath: optional(text),
  genres: optional(list(text)),
  contentRating: optional(text),
  episodes: optional(record(savedEpisodeSchema)),
  artworkSource: choices(["tmdb", "tvmaze", "none"]),
})

export type SavedArtwork = typeof savedArtworkSchema.Type

const galleryIdentitySchema: Decoder<GalleryIdentity> = struct({
  mediaKind: choices(["movie", "tv"]),
  normalizedTitle: text,
  requestTitle: text,
  displayTitle: text,
  requireExactTitleMatch: optional(flag),
  year: optional(numeric),
  seasonNumber: optional(numeric),
})

const linkCardSchema = struct({
  fileCount: integer,
  identity: optional(galleryIdentitySchema),
  collection: optional(MediaArtworkRequestSchema),
})

export type LinkCard = typeof linkCardSchema.Type

export const linkFilesSchema = struct({
  id: nonempty,
  version: integer,
  extractedLinks: list(extractedLinkSchema),
  openedUrls: list(text),
  resolvedMirrors: record(list(extractedLinkSchema)),
})

export type LinkFiles = typeof linkFilesSchema.Type

export const linkFilesResponseSchema = struct({ files: list(linkFilesSchema) })

export const LINK_FILES_REQUEST_LIMIT = 24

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
  card: optional(linkCardSchema),
  filesVersion: optional(integer),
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
