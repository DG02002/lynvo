import type { Decoder } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import {
  choices,
  flag,
  list,
  literal,
  nonempty,
  numeric,
  optional,
  struct,
  text,
  union,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

import { extractedLinkSchema } from "./extracted-link"
import { linkDebugLogEntrySchema } from "./link-debug-log"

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
    mirrors: list(extractedLinkSchema),
  }),
  attachFolder: struct({
    kind: literal("attachFolder"),
    linkKey: nonempty,
    linkUrl: nonempty,
    children: list(extractedLinkSchema),
  }),
  removeExtractedLink: struct({
    kind: literal("removeExtractedLink"),
    linkKey: nonempty,
    linkUrl: optional(text),
  }),
  replaceExtraction: struct({
    kind: literal("replaceExtraction"),
    extractedLinks: list(extractedLinkSchema),
    debugLogEntry: optional(linkDebugLogEntrySchema),
    selectionFinalized: optional(flag),
    isIncomplete: optional(flag),
  }),
  appendDebugLog: struct({
    kind: literal("appendDebugLog"),
    debugLogEntry: linkDebugLogEntrySchema,
  }),
}

export type LinkOperation =
  | typeof operations.markOpened.Type
  | typeof operations.setArtwork.Type
  | typeof operations.cacheMirrors.Type
  | typeof operations.attachFolder.Type
  | typeof operations.removeExtractedLink.Type
  | typeof operations.replaceExtraction.Type
  | typeof operations.appendDebugLog.Type

export const linkOperationSchema: Decoder<LinkOperation> = union([
  operations.markOpened,
  operations.setArtwork,
  operations.cacheMirrors,
  operations.attachFolder,
  operations.removeExtractedLink,
  operations.replaceExtraction,
  operations.appendDebugLog,
])
