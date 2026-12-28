import type { LinkFiles, SavedLinkApiRecord } from "~shared/api-contracts"

import { parseLinkMetadata } from "~/features/links/link-metadata-normalization"
import { withLinkFiles } from "~/features/links/link-operations"
import { toLinkViewItem } from "~/features/links/link-view-models"
import type { LinkExtractionStatus, LinkViewItem } from "~/features/links/types"

export const savedLinkApiRecordToViewItem = (
  record: SavedLinkApiRecord,
  files?: LinkFiles
): LinkViewItem | undefined => {
  try {
    const extractionStatus: LinkExtractionStatus = {
      state: record.extractionState ?? "complete",
    }
    if (record.extractionError) {
      extractionStatus.error = record.extractionError
    }
    const metadata = parseLinkMetadata(record.metaJson)
    const item = toLinkViewItem({
      id: record.id,
      url: record.url,
      title: record.title ?? undefined,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      metadata: files ? withLinkFiles(metadata, files) : metadata,
    })
    item.card = record.card
    item.isMissingFiles = record.filesVersion !== undefined && !files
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

export const createRecordViews = () => {
  const views = new WeakMap<
    SavedLinkApiRecord,
    { readonly files: LinkFiles | undefined; readonly item: LinkViewItem }
  >()
  return {
    read: (
      record: SavedLinkApiRecord,
      loaded: LinkFiles | undefined
    ): LinkViewItem | undefined => {
      const files = record.filesVersion === undefined ? undefined : loaded
      const known = views.get(record)
      if (known && known.files === files) {
        return known.item
      }
      const item = savedLinkApiRecordToViewItem(record, files)
      if (item) {
        views.set(record, { files, item })
      }
      return item
    },
  }
}
