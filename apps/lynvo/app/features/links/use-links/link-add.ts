import { getFilenameFromUrl, getLinkTitle } from "~shared/link-title"

import { getLinkErrorMessage } from "~/features/links/link-error-message"
import { createLinkMetadata } from "~/features/links/link-metadata-normalization"
import type {
  ExtractedLink,
  LinkExtractionStatus,
  MetaData,
} from "~/features/links/types"
import { showErrorToast } from "~/lib/toast-notifications"

import { createLinkViewItem } from "./link-items"

export const buildLinkViewItem = ({
  targetUrl,
  meta,
  extractedLinks,
  extractionStatus,
}: {
  targetUrl: string
  meta?: MetaData
  extractedLinks?: Array<ExtractedLink>
  extractionStatus?: LinkExtractionStatus
}) => {
  const resolvedMeta = meta ?? { title: getFilenameFromUrl(targetUrl) }
  const title = getLinkTitle(targetUrl, resolvedMeta, extractedLinks)
  const metadata = createLinkMetadata({
    meta: resolvedMeta,
    extractedLinks,
  })

  return {
    title,
    metadata,
    item: createLinkViewItem({
      targetUrl,
      title,
      metadata,
      extractionStatus,
    }),
  }
}

export const buildQueuedLinkViewItem = (targetUrl: string) =>
  buildLinkViewItem({
    targetUrl,
    meta: { title: getFilenameFromUrl(targetUrl) },
    extractedLinks: [],
    extractionStatus: { state: "queued" },
  })

export const showSaveError = (cause: unknown) => {
  console.error(cause)
  showErrorToast({
    title: "Couldn’t save the link",
    description: getLinkErrorMessage(cause, "Unable to save link. Try again."),
  })
}
