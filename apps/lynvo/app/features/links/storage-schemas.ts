import type { Decoder } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import {
  choices,
  flag,
  json,
  lazy,
  list,
  literal,
  nonempty,
  numeric,
  optional,
  record,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

import type {
  ExtractedLink,
  LinkDebugLogEntry,
  LinkMetadata,
  MetaData,
} from "./types"

const hasConsistentNodeKind = (link: ExtractedLink): boolean => {
  const canResolve = Boolean(link.nodeUrl || link.resourceId)
  switch (link.mediaNodeKind) {
    case "playable":
      return Boolean(link.url) && link.type === "file" && !canResolve
    case "resolvable":
      return canResolve && link.type === "folder"
    default:
      return !link.url && link.type === "folder" && !canResolve
  }
}

export const extractedLinkSchema: Decoder<ExtractedLink> = struct({
  nodeKey: optional(nonempty),
  url: optional(nonempty),
  nodeUrl: optional(nonempty),
  resourceId: optional(nonempty),
  label: text,
  id: optional(text),
  badge: optional(text),
  type: optional(choices(["file", "folder"])),
  children: optional(list(lazy(() => extractedLinkSchema))),
  childrenResolved: optional(flag),
  rangeRequest: optional(choices(["supported", "unsupported", "unknown"])),
  expiry: optional(numeric),
  expirySource: optional(
    choices(["signed-url", "expires-header", "cache-control"])
  ),
  status: optional(choices(["up", "down"])),
  opened: optional(flag),
  size: optional(text),
  sourceName: optional(text),
  selectable: optional(flag),
  copyOnly: optional(flag),
  mediaNodeKind: choices(["group", "resolvable", "playable"]),
  resolutionKind: optional(choices(["folder", "mirrors"])),
}).refine(hasConsistentNodeKind, "Invalid media node invariants")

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

export const linkDebugLogEntrySchema: Decoder<LinkDebugLogEntry> = struct({
  at: numeric,
  pluginServerId: optional(text),
  pluginId: optional(text),
  outcome: choices(["complete", "failed", "pending", "requeued"]),
  requestId: optional(text),
  errorCode: optional(text),
  detail: optional(text),
  httpStatus: optional(numeric),
  nodeCount: optional(numeric),
  durationMs: optional(numeric),
  attempt: optional(numeric),
})

export const linkMetadataSchema: Decoder<LinkMetadata> = struct({
  schemaVersion: literal(3),
  source: record(json),
  extraction: struct({
    extractedLinks: list(extractedLinkSchema),
    extractedAt: optional(numeric),
    selectionFinalized: optional(flag),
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
      /** TMDB movie and tv ids are separate namespaces; by-id lookups
          need the kind to pick the right details endpoint. */
      mediaKind: optional(choices(["movie", "tv"])),
    })
  ),
})

export const parseCanonicalLinkMetadataJson = (metadataJson: string) =>
  linkMetadataSchema.parse(JSON.parse(metadataJson))
