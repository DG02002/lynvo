import { libraryActions } from "~/features/links/library-actions"
import {
  getLinkViewItemExtractedLinks,
  getLinkViewItemFlatMeta,
} from "~/features/links/link-metadata-accessors"
import { attachResolvedChildren } from "~/features/links/link-tree-metadata"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"
import { extractionOrchestration } from "~/lib/extraction/orchestration"
import { showErrorToast } from "~/lib/toast-notifications"
import { getUserFacingErrorMessage } from "~/lib/user-facing-error"

import {
  expandFolder,
  expandMirror,
  hardRefresh,
  prefetchMirror,
  retryExtraction,
  softRefresh,
} from "./refresh-actions"
import {
  addPluginDomain,
  confirmSelection,
  dismissPluginDomain,
  saveLink,
} from "./save-actions"
import { openSelectionDialog, selectionDialogStore } from "./stores"

const expandSelectionFolder = async (
  linkId: string,
  linkUrl: string
): Promise<Array<ExtractedLink> | null> => {
  const { meta, originalUrl } = selectionDialogStore.getSnapshot()
  try {
    const resolvedChildren = await extractionOrchestration.resolveFolder({
      folderUrl: linkUrl,
      pluginServerId: meta.pluginServerId,
      pluginId: meta.pluginId,
    })
    const current = selectionDialogStore.getSnapshot()
    if (current.originalUrl === originalUrl) {
      selectionDialogStore.set({
        ...current,
        links: attachResolvedChildren({
          links: current.links,
          linkId,
          linkUrl,
          resolvedChildren,
        }),
      })
    }
    return resolvedChildren
  } catch (error) {
    console.error(error)
    showErrorToast({
      title: "The folder couldn’t be opened",
      description: getUserFacingErrorMessage(error, "Try again."),
    })
    return null
  }
}

const chooseLinks = (item: LinkViewItem): void => {
  const links = getLinkViewItemExtractedLinks(item)
  if (links.length >= 2) {
    openSelectionDialog({
      originalUrl: item.url,
      links,
      meta: getLinkViewItemFlatMeta(item),
      existingItemId: item.id,
    })
  }
}

export const commands = {
  library: libraryActions,
  addPluginDomain,
  chooseLinks,
  confirmSelection,
  dismissPluginDomain,
  expandFolder,
  expandMirror,
  expandSelectionFolder,
  hardRefresh,
  prefetchMirror,
  retryExtraction,
  saveLink,
  softRefresh,
}
