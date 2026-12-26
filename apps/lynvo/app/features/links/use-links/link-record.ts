import type { SavedLinkApiRecord } from "~shared/api-contracts"

import { parseLinkMetadata } from "~/features/links/link-metadata-normalization"
import { toLinkViewItem } from "~/features/links/link-view-models"
import type { LinkExtractionStatus, LinkViewItem } from "~/features/links/types"

export const savedLinkApiRecordToViewItem = (
  record: SavedLinkApiRecord
): LinkViewItem | undefined => {
  try {
    const extractionStatus: LinkExtractionStatus = {
      state: record.extractionState ?? "complete",
    }
    if (record.extractionError) {
      extractionStatus.error = record.extractionError
    }
    const item = toLinkViewItem({
      id: record.id,
      url: record.url,
      title: record.title ?? undefined,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      metadata: parseLinkMetadata(record.metaJson),
    })
    item.extractionStatus = extractionStatus
    if (record.artwork) {
      item.artwork = record.artwork
    }
    return item
  } catch (error) {
    console.error("Unable to read saved link", { linkId: record.id, error })
    return undefined
  }
}
