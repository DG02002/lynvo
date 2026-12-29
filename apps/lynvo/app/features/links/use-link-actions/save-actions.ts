import type { PluginDomainCredentials } from "~/components/links/add-plugin-domain-alert-dialog"
import { libraryActions } from "~/features/links/library-actions"
import { getLinkErrorMessage } from "~/features/links/link-error-message"
import {
  getLinkViewItemExtractedLinks,
  getLinkViewItemFlatMeta,
} from "~/features/links/link-metadata-accessors"
import {
  createCredentialRequiredSuggestion,
  createPluginDomainSuggestion,
} from "~/features/links/plugin-domain-suggestion"
import {
  confirmSaveIntent,
  resolveSaveIntent,
} from "~/features/links/save-intent"
import {
  clearDismissedPluginDomainSuggestion,
  dismissPluginDomainSuggestion,
  shouldOfferPluginDomainSuggestion,
} from "~/features/links/saved-link-interaction"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"
import {
  libraryStore,
  loadLinkFiles,
  readLinkAttempts,
} from "~/features/links/use-links"
import { getShouldAutoSaveAllLinks } from "~/features/site/settings/auto-save-links-preference"
import { client } from "~/lib/api/client"
import { parsePluginDomainCandidate } from "~/lib/plugin-domain"
import type { PluginDomainSuggestion } from "~/lib/plugin-domain"
import { clearPendingShare } from "~/lib/shared-link"
import { showErrorToast } from "~/lib/toast-notifications"
import { getSaveIntentErrorMessage } from "~/lib/user-facing-error"
import type { SaveIntentErrorKind } from "~/lib/user-facing-error"

import { retryExtraction } from "./refresh-actions"
import {
  vibrateSaveFailure,
  vibrateSaveStart,
  vibrateSaveSuccess,
} from "./save-feedback"
import {
  addLinkDialogStore,
  highlightLink,
  openSelectionDialog,
  saveInputStore,
  saveStatusStore,
  selectionDialogStore,
  setSelectionDialogOpen,
  updateSaveStatus,
} from "./stores"

const showSaveIntentError = (errorKind: SaveIntentErrorKind): void => {
  const message = getSaveIntentErrorMessage(errorKind)
  if (message) {
    updateSaveStatus({
      error: { kind: "generic", message },
      duplicateLinkId: null,
    })
  }
}

const offerPluginDomain = async (
  suggestion: PluginDomainSuggestion | undefined
): Promise<boolean> => {
  try {
    const pluginDomainSuggestion = await shouldOfferPluginDomainSuggestion(
      suggestion,
      () => client.pluginDomains.list()
    )
    if (pluginDomainSuggestion) {
      updateSaveStatus({ pluginDomainSuggestion })
      return true
    }
  } catch (error) {
    console.error(error)
  }
  return false
}

const offerLinkChoice = async ({ id, url }: LinkViewItem): Promise<void> => {
  try {
    await loadLinkFiles(id ? [id] : [])
  } catch (error) {
    showErrorToast({
      title: "Couldn’t load this link’s files",
      description: "Open the saved link to try again.",
    })
    console.error(error)
    return
  }
  const item = libraryStore.find(url, id)
  const links = item ? getLinkViewItemExtractedLinks(item) : []
  if (item && links.length >= 2) {
    openSelectionDialog({
      originalUrl: item.url,
      links,
      meta: getLinkViewItemFlatMeta(item),
      existingItemId: item.id,
    })
  }
}

const isShownInAddLinkDialog = ({ id }: LinkViewItem): boolean =>
  addLinkDialogStore.getSnapshot() &&
  saveStatusStore.getSnapshot().savedLinkId === id

const reportFinishedSave = async (item: LinkViewItem): Promise<void> => {
  const failed = item.extractionStatus?.state === "failed"
  if (failed) {
    vibrateSaveFailure()
  } else {
    vibrateSaveSuccess()
    if (!getShouldAutoSaveAllLinks()) {
      void offerLinkChoice(item)
    }
  }
  const suggestion = failed
    ? createCredentialRequiredSuggestion(
        item,
        (await readLinkAttempts(item)).at(-1)
      )
    : createPluginDomainSuggestion(
        parsePluginDomainCandidate(item.url),
        getLinkViewItemFlatMeta(item)
      )
  const { pluginDomainSuggestion } = saveStatusStore.getSnapshot()
  const wasOffered = await offerPluginDomain(
    pluginDomainSuggestion ? undefined : suggestion
  )
  if (failed && !wasOffered && !isShownInAddLinkDialog(item)) {
    showErrorToast({
      title: "Couldn’t load the saved link",
      description:
        item.extractionStatus?.error ??
        "Extraction failed. Open the link menu to refresh or remove it.",
    })
  }
}

const isFinished = ({ extractionStatus }: LinkViewItem): boolean =>
  extractionStatus?.state === "complete" || extractionStatus?.state === "failed"

const followLibrary = (): void => {
  const { items } = libraryStore.getState()
  const { duplicateLinkId, pendingLinkIds } = saveStatusStore.getSnapshot()
  if (
    duplicateLinkId &&
    !items.some((item) => (item.id || item.url) === duplicateLinkId)
  ) {
    updateSaveStatus({ error: null, duplicateLinkId: null })
  }
  if (pendingLinkIds.size === 0) {
    return
  }
  for (const item of items) {
    if (item.id && pendingLinkIds.has(item.id) && isFinished(item)) {
      const remaining = new Set(saveStatusStore.getSnapshot().pendingLinkIds)
      remaining.delete(item.id)
      updateSaveStatus({ pendingLinkIds: remaining })
      highlightLink(item.id)
      void reportFinishedSave(item)
    }
  }
}

libraryStore.subscribe(followLibrary)

export const saveLink = async (overrideUrl?: string): Promise<void> => {
  const currentUrl = saveInputStore.getSnapshot()
  if ((overrideUrl ?? currentUrl).trim()) {
    vibrateSaveStart()
  }
  updateSaveStatus({ error: null, duplicateLinkId: null, savedLinkId: null })
  try {
    const result = await resolveSaveIntent({
      overrideUrl,
      currentUrl,
      links: libraryStore.getState().items,
      enqueueLink: libraryActions.enqueue,
    })
    if (result.kind === "error") {
      showSaveIntentError(result.errorKind)
      return
    }
    highlightLink(result.linkId)
    if (result.kind === "duplicate") {
      updateSaveStatus({
        error: { kind: "duplicate" },
        duplicateLinkId: result.linkId,
      })
      return
    }
    clearPendingShare(overrideUrl ?? currentUrl)
    saveInputStore.set("")
    updateSaveStatus({
      savedLinkId: result.linkId,
      pendingLinkIds: new Set(saveStatusStore.getSnapshot().pendingLinkIds).add(
        result.linkId
      ),
    })
    followLibrary()
  } catch (error) {
    console.error(error)
    showErrorToast({
      title: "Couldn’t save the link",
      description: getLinkErrorMessage(
        error,
        "Unable to save link. Try again."
      ),
    })
  }
}

export const confirmSelection = async (
  selectedLinks: Array<ExtractedLink>
): Promise<void> => {
  const { originalUrl, meta, existingItemId, pluginDomainSuggestion } =
    selectionDialogStore.getSnapshot()
  try {
    const result = await confirmSaveIntent({
      selectedLinks,
      originalUrl,
      meta,
      existingItemId,
      addLink: libraryActions.add,
      pluginDomainSuggestion,
    })
    if (result.kind === "error") {
      showSaveIntentError(result.errorKind)
      return
    }
    if (result.kind === "updated") {
      libraryActions.change(result.itemUrl, {
        kind: "replaceExtraction",
        extractedLinks: result.links,
      })
    }
    setSelectionDialogOpen(false)
    clearPendingShare(originalUrl)
    saveInputStore.set("")
    vibrateSaveSuccess()
    void offerPluginDomain(result.pluginDomainSuggestion)
  } catch (error) {
    console.error(error)
    showErrorToast({
      title: "Couldn’t save the selected links",
      description: getLinkErrorMessage(
        error,
        "Unable to save the selected links. Try again."
      ),
    })
  }
}

export const dismissPluginDomain = (): void => {
  const { pluginDomainSuggestion } = saveStatusStore.getSnapshot()
  if (
    pluginDomainSuggestion &&
    !pluginDomainSuggestion.requiredCredentialKind
  ) {
    dismissPluginDomainSuggestion(pluginDomainSuggestion)
  }
  updateSaveStatus({ pluginDomainSuggestion: null })
}

export const addPluginDomain = async (
  credentials?: PluginDomainCredentials
): Promise<void> => {
  const { pluginDomainSuggestion: suggestion, isAddingPluginDomain } =
    saveStatusStore.getSnapshot()
  if (!suggestion || isAddingPluginDomain) {
    return
  }
  updateSaveStatus({ isAddingPluginDomain: true })
  try {
    await client.pluginDomains.create({
      payload: {
        domain: suggestion.domain,
        pluginServerId: suggestion.pluginServerId,
        pluginId: suggestion.pluginId,
        username: credentials?.username ?? suggestion.username,
        password: credentials?.password ?? suggestion.password,
      },
    })
    clearDismissedPluginDomainSuggestion(suggestion)
    updateSaveStatus({ pluginDomainSuggestion: null })
    if (suggestion.retryUrl) {
      void retryExtraction(suggestion.retryUrl)
    }
  } catch (error) {
    showErrorToast({
      title: "Couldn’t add the plugin domain",
      description: getLinkErrorMessage(
        error,
        "Unable to add the plugin domain. Try again."
      ),
    })
  } finally {
    updateSaveStatus({ isAddingPluginDomain: false })
  }
}
