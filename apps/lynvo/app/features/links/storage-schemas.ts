import type { Decoder } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import {
  choices,
  flag,
  json,
  list,
  literal,
  numeric,
  optional,
  record,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { extractedLinkSchema } from "~shared/extracted-link"
import { linkDebugLogEntrySchema } from "~shared/link-debug-log"

import type { LinkMetadata, MetaData } from "./types"

export const metadataSchema: Decoder<MetaData> = struct({
  filename: optional(text),
  contentType: optional(text),
  contentLength: optional(numeric),
  lastModified: optional(text),
  rangeRequest: optional(choices(["supported", "unsupported", "unknown"])),
  pluginName: optional(text),
  pluginIcon: optional(text),
  pluginId: optional(text),
  sourceName: optional(text),
  sourceIconUrl: optional(text),
  sourceStatus: optional(
    choices(["active", "maintenance", "degraded", "down"])
  ),
  sourceVersion: optional(text),
  sourceCredentialKind: optional(choices(["domain-password", "http-basic"])),
  routeSourceName: optional(text),
  routeSourceIconUrl: optional(text),
  audio: optional(text),
  pageTitle: optional(text),
  title: optional(text),
  badge: optional(text),
  pluginServerId: optional(text),
})

export const linkMetadataSchema: Decoder<LinkMetadata> = struct({
  schemaVersion: literal(3),
  source: record(json),
  extraction: struct({
    extractedLinks: list(extractedLinkSchema),
    extractedAt: optional(numeric),
    selectionFinalized: optional(flag),
    isIncomplete: optional(flag),
  }),
  playback: struct({
    openedUrls: list(text),
    resolvedMirrors: optional(record(list(extractedLinkSchema))),
  }),
  debugLog: optional(list(linkDebugLogEntrySchema)),
  artwork: optional(
    struct({
      providerId: numeric,
      title: text,
      year: optional(numeric),
      mediaKind: optional(choices(["movie", "tv"])),
    })
  ),
})

export const parseCanonicalLinkMetadataJson = (metadataJson: string) =>
  linkMetadataSchema.parse(JSON.parse(metadataJson))
