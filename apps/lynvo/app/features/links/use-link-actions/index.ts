import { useEffect, useSyncExternalStore } from "react"

import type { PluginDomainCredentials } from "~/components/links/add-plugin-domain-alert-dialog"
import type { SavedLinkInteractionError } from "~/features/links/saved-link-interaction"
import type { ExtractedLink } from "~/features/links/types"
import { useExternalStore } from "~/lib/external-store"

import { linkItemActions } from "./item-actions"
import { preloadCommands, runCommand } from "./run-command"
import {
  extractingItemsStore,
  highlightedLinkStore,
  resetSaveStatus,
  saveStatusStore,
  selectionDialogStore,
  setSelectionDialogOpen,
  updateSaveStatus,
} from "./stores"

const whileSaving = async (task: () => Promise<void | null>): Promise<void> => {
  updateSaveStatus({ isSaving: true })
  try {
    await task()
  } finally {
    updateSaveStatus({ isSaving: false })
  }
}

const saveLink = async (overrideUrl?: string): Promise<void> => {
  if (!saveStatusStore.getSnapshot().isSaving) {
    await whileSaving(() => runCommand((run) => run.saveLink(overrideUrl)))
  }
}

const setSaveError = (error: SavedLinkInteractionError | null): void =>
  updateSaveStatus({ error })

const confirmSelection = (selected: Array<ExtractedLink>): Promise<void> =>
  whileSaving(() => runCommand((run) => run.confirmSelection(selected)))

const expandSelectionFolder = (linkId: string, linkUrl: string) =>
  runCommand((run) => run.expandSelectionFolder(linkId, linkUrl))

const addPluginDomain = (credentials?: PluginDomainCredentials) =>
  runCommand((run) => run.addPluginDomain(credentials))

const dismissPluginDomain = (): void =>
  void runCommand((run) => run.dismissPluginDomain())

export const useLinkActions = () => {
  const error = useStatusField("error")
  const isSaving = useStatusField("isSaving")
  const savedLinkId = useStatusField("savedLinkId")
  const duplicateLinkId = useStatusField("duplicateLinkId")
  useEffect(() => {
    preloadCommands()
    return resetSaveStatus
  }, [])

  return {
    input: {
      error,
      setError: setSaveError,
      saveLink,
      isSaving,
      savedLinkId: savedLinkId ?? duplicateLinkId,
    },
    linkItemActions,
  }
}
const useStatusField = <
  Key extends keyof ReturnType<typeof saveStatusStore.getSnapshot>,
>(
  key: Key
) => {
  const snapshot = () => saveStatusStore.getSnapshot()[key]
  return useSyncExternalStore(saveStatusStore.subscribe, snapshot, snapshot)
}
export const useIsExtracting = (key: string | undefined) => {
  const snapshot = () =>
    key !== undefined && extractingItemsStore.getSnapshot().has(key)
  return useSyncExternalStore(
    extractingItemsStore.subscribe,
    snapshot,
    snapshot
  )
}
export const useIsHighlighted = (ids: ReadonlyArray<string | undefined>) => {
  const snapshot = () => {
    const id = highlightedLinkStore.getSnapshot()
    return id !== null && ids.includes(id)
  }
  return useSyncExternalStore(
    highlightedLinkStore.subscribe,
    snapshot,
    snapshot
  )
}
export const useExtractingKeys = (keys: ReadonlyArray<string>) => {
  const snapshot = () =>
    keys
      .map((key) => Number(extractingItemsStore.getSnapshot().has(key)))
      .join("")
  const flags = useSyncExternalStore(
    extractingItemsStore.subscribe,
    snapshot,
    snapshot
  )
  return new Set(keys.filter((_, index) => flags[index] === "1"))
}
export const useSaveDialogs = () => {
  const selection = useExternalStore(selectionDialogStore)
  const status = useExternalStore(saveStatusStore)
  return {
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
    pluginDomainDialog: {
      suggestion: status.pluginDomainSuggestion,
      isAdding: status.isAddingPluginDomain,
      add: addPluginDomain,
      dismiss: dismissPluginDomain,
    },
  }
}

export {
  addLinkDialogStore,
  clearSaveInput,
  closeAddLinkDialog,
  highlightLink,
  openAddLinkDialog,
  saveInputStore,
} from "./stores"
