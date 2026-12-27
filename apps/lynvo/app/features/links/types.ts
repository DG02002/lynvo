import type {
  JsonValue,
  RangeRequestCapability,
} from "@dg02002/lynvo-plugin-server-protocol"
import type { MediaArtworkIdentity } from "@lynvo/lynvo-plugin-server/artwork-contracts"
import type { LinkCard, SavedArtwork } from "~shared/api-contracts"
import type { ExtractedLink } from "~shared/extracted-link"
import type { LinkDebugLogEntry } from "~shared/link-debug-log"

export type { ExtractedLink } from "~shared/extracted-link"
export type { LinkDebugLogEntry } from "~shared/link-debug-log"

export interface LinkExtractionStatus {
  state: "queued" | "running" | "complete" | "failed"
  error?: string
}

export interface LinkMetadata {
  schemaVersion: 3
  source: Record<string, JsonValue>
  extraction: {
    extractedLinks: Array<ExtractedLink>
    extractedAt?: number
    selectionFinalized?: boolean
    isIncomplete?: boolean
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
  card?: LinkCard
  isMissingFiles?: boolean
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
