import type { Decoder } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import {
  choices,
  flag,
  literal,
  nonempty,
  numeric,
  optional,
  struct,
  text,
  union,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

const operations = {
  markOpened: struct({ kind: literal("markOpened"), linkUrl: nonempty }),
  setArtwork: struct({
    kind: literal("setArtwork"),
    providerId: numeric,
    title: nonempty,
    year: optional(numeric),
    mediaKind: optional(choices(["movie", "tv"])),
  }),
  cacheMirrors: struct({
    kind: literal("cacheMirrors"),
    lazyItemUrl: nonempty,
    mirrorsJson: nonempty,
  }),
  removeExtractedLink: struct({
    kind: literal("removeExtractedLink"),
    linkKey: nonempty,
    linkUrl: optional(text),
  }),
  replaceExtraction: struct({
    kind: literal("replaceExtraction"),
    expectedExtractionJson: nonempty,
    extractedLinksJson: nonempty,
    debugLogEntryJson: optional(nonempty),
    selectionFinalized: optional(flag),
  }),
  appendDebugLog: struct({
    kind: literal("appendDebugLog"),
    debugLogEntryJson: nonempty,
  }),
}

export type SavedLinkMetadataOperation =
  | typeof operations.markOpened.Type
  | typeof operations.setArtwork.Type
  | typeof operations.cacheMirrors.Type
  | typeof operations.removeExtractedLink.Type
  | typeof operations.replaceExtraction.Type
  | typeof operations.appendDebugLog.Type

export const savedLinkMetadataOperationSchema: Decoder<SavedLinkMetadataOperation> =
  union([
    operations.markOpened,
    operations.setArtwork,
    operations.cacheMirrors,
    operations.removeExtractedLink,
    operations.replaceExtraction,
    operations.appendDebugLog,
  ])
