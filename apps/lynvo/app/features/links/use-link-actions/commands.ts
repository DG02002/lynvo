import { libraryActions } from "~/features/links/library-actions"
import { attachResolvedChildren } from "~/features/links/link-tree-metadata"
import type { ExtractedLink } from "~/features/links/types"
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
import { selectionDialogStore } from "./stores"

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

export const commands = {
  library: libraryActions,
  addPluginDomain,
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
