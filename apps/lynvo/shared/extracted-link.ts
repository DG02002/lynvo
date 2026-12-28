import type {
  ExpirySource,
  RangeRequestCapability,
} from "@dg02002/lynvo-plugin-server-protocol"
import type { Decoder } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import {
  choices,
  flag,
  lazy,
  list,
  nonempty,
  numeric,
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

export interface ExtractedLink {
  nodeKey?: string
  url?: string
  nodeUrl?: string
  resourceId?: string
  label: string
  id?: string
  badge?: string
  type?: "file" | "folder"
  children?: Array<ExtractedLink>
  childrenResolved?: boolean
  rangeRequest?: RangeRequestCapability
  expiry?: number
  expirySource?: ExpirySource
  status?: "up" | "down"
  opened?: boolean
  size?: string
  sourceName?: string
  selectable?: boolean
  copyOnly?: boolean
  autoPick?: number
  mediaNodeKind: "group" | "resolvable" | "playable"
  resolutionKind?: "folder" | "mirrors"
}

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
  autoPick: optional(numeric),
  mediaNodeKind: choices(["group", "resolvable", "playable"]),
  resolutionKind: optional(choices(["folder", "mirrors"])),
}).refine(hasConsistentNodeKind, "Invalid media node invariants")
