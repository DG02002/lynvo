import type {
  ExpirySource,
  JsonValue,
  RangeRequestCapability,
} from "@dg02002/lynvo-plugin-server-protocol"
import type { MediaArtworkIdentity } from "@lynvo/lynvo-plugin-server/artwork-contracts"
import type { SavedArtwork } from "~shared/api-contracts"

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
  mediaNodeKind: "group" | "resolvable" | "playable"
  resolutionKind?: "folder" | "mirrors"
}

export interface LinkExtractionStatus {
  state: "queued" | "running" | "complete" | "failed"
  error?: string
}

export interface LinkDebugLogEntry {
  at: number
  pluginServerId?: string
  pluginId?: string
  outcome: "complete" | "failed" | "pending" | "requeued"
  requestId?: string
  errorCode?: string
  detail?: string
  httpStatus?: number
  nodeCount?: number
  durationMs?: number
  attempt?: number
}

export interface LinkMetadata {
  schemaVersion: 3
  source: Record<string, JsonValue>
  extraction: {
    extractedLinks: Array<ExtractedLink>
    extractedAt?: number
    selectionFinalized?: boolean
  }
  playback: {
    openedUrls: Array<string>
    resolvedMirrors?: Record<string, Array<ExtractedLink>>
  }
  debugLog?: Array<LinkDebugLogEntry>
  artwork?: MediaArtworkIdentity
}

export interface MetaData {
  filename?: string
  contentType?: string
  contentLength?: number
  lastModified?: string
  rangeRequest?: RangeRequestCapability
  pluginName?: string
  pluginIcon?: string
  pluginId?: string
  sourceName?: string
  sourceIconUrl?: string
  sourceStatus?: "active" | "maintenance" | "degraded" | "down"
  sourceVersion?: string
  sourceCredentialKind?: "domain-password" | "http-basic"
  routeSourceName?: string
  routeSourceIconUrl?: string
  audio?: string
  pageTitle?: string
  title?: string
  badge?: string
  pluginServerId?: string
}

export interface LinkViewItem {
  url: string
  timestamp: number
  updatedAt?: number
  title?: string
  id?: string
  metadata: LinkMetadata
  extractionStatus?: LinkExtractionStatus
  artwork?: SavedArtwork
}

export type LinkWriteResult =
  | { readonly kind: "saved"; readonly id: string }
  | { readonly kind: "failed"; readonly cause: unknown }

export interface SavedLinkListItem extends LinkViewItem {
  kind: "saved"
}

interface LinkListItemMap {
  saved: SavedLinkListItem
}

export type LinkListItem = LinkListItemMap[keyof LinkListItemMap]
