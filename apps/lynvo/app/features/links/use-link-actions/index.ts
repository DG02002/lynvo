import { attachResolvedChildren } from "~/features/links/link-tree-metadata"
import type { ExtractedLink, SavedLinkListItem } from "~/features/links/types"
import { useExternalStore } from "~/lib/external-store"
import { extractionOrchestration } from "~/lib/extraction/orchestration"
import { showErrorToast } from "~/lib/toast-notifications"
import { getUserFacingErrorMessage } from "~/lib/user-facing-error"

import { linkItemActions } from "./item-actions"
import { useSaveActions } from "./save-actions"
import {
  extractingItemsStore,
  highlightedLinkStore,
  selectionDialogStore,
  setSelectionDialogOpen,
} from "./stores"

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

export const useLinkActions = (links: Array<SavedLinkListItem>) => {
  const extractingItems = useExternalStore(extractingItemsStore)
  const highlightedId = useExternalStore(highlightedLinkStore)
  const selection = useExternalStore(selectionDialogStore)
  const {
    isSaving,
    error,
    setError,
    extractionPreview,
    handleSave,
    confirmSelection,
    pluginDomainDialog,
  } = useSaveActions(links)

  return {
    input: { error, setError, extractionPreview, handleSave, isSaving },
    extractingItems,
    highlightedId,
    linkItemActions,
    selectionDialog: {
      state: selection,
      setOpen: setSelectionDialogOpen,
      display: {
        pluginIcon: selection.meta.sourceIconUrl || selection.meta.pluginIcon,
        pluginName: selection.meta.sourceName || selection.meta.pluginName,
        pageTitle: selection.meta.pageTitle || selection.meta.filename,
        audioInfo: selection.meta.audio,
      },
      confirmSelection,
      expandFolder: expandSelectionFolder,
    },
    pluginDomainDialog,
  }
}

export { highlightLink, saveInputStore } from "./stores"
export type { ExtractionPreview } from "./action-types"
