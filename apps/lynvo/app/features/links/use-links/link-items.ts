import type {
  LinkExtractionStatus,
  LinkMetadata,
  LinkViewItem,
} from "~/features/links/types"

export interface CreateLinkViewItemOptions {
  targetUrl: string
  title: string
  metadata: LinkMetadata
  extractionStatus?: LinkExtractionStatus
}

export const createLinkViewItem = ({
  targetUrl,
  title,
  metadata,
  extractionStatus,
}: CreateLinkViewItemOptions): LinkViewItem => {
  return {
    url: targetUrl,
    title,
    timestamp: Date.now(),
    updatedAt: Date.now(),
    metadata,
    extractionStatus: extractionStatus ?? { state: "complete" },
  }
}
