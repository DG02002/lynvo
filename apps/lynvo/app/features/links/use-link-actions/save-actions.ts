import { useCallback, useEffect, useRef, useState } from "react"

import type { PluginDomainCredentials } from "~/components/links/add-plugin-domain-alert-dialog"
import { getLinkErrorMessage } from "~/features/links/link-error-message"
import { getLinkViewItemFlatMeta } from "~/features/links/link-metadata-accessors"
import {
  createCredentialRequiredSuggestion,
  createPluginDomainSuggestion,
} from "~/features/links/plugin-domain-suggestion"
import {
  confirmSaveIntent,
  resolveSaveIntent,
} from "~/features/links/save-intent"
import type {
  ConfirmSaveIntentResult,
  SaveIntentResult,
} from "~/features/links/save-intent"
import {
  clearDismissedPluginDomainSuggestion,
  dismissPluginDomainSuggestion,
  shouldOfferPluginDomainSuggestion,
} from "~/features/links/saved-link-interaction"
import type {
  SavedLinkInteractionError,
  SavedLinkInteractionReporter,
} from "~/features/links/saved-link-interaction"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"
import { libraryActions } from "~/features/links/use-links"
import { client } from "~/lib/api/client"
import { parsePluginDomainCandidate } from "~/lib/plugin-domain"
import type { PluginDomainSuggestion } from "~/lib/plugin-domain"
import { showErrorToast, showSuccessToast } from "~/lib/toast-notifications"
import { getSaveIntentErrorMessage } from "~/lib/user-facing-error"

import type { ExtractionPreview } from "./action-types"
import { retryExtraction } from "./refresh-actions"
import {
  vibrateSaveFailure,
  vibrateSaveStart,
  vibrateSaveSuccess,
} from "./save-feedback"
import {
  highlightLink,
  openSelectionDialog,
  saveInputStore,
  selectionDialogStore,
  setSelectionDialogOpen,
} from "./stores"

export const useSaveActions = (links: Array<LinkViewItem>) => {
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<SavedLinkInteractionError | null>(null)
  const [extractionPreview, setExtractionPreview] =
    useState<ExtractionPreview | null>(null)
  const [isAddingPluginDomain, setIsAddingPluginDomain] = useState(false)
  const [pluginDomainSuggestion, setPluginDomainSuggestion] =
    useState<PluginDomainSuggestion | null>(null)
  const pendingQueuedLinkIdsRef = useRef<Set<string>>(new Set())
  const duplicateLinkIdRef = useRef<string | null>(null)
  const isSavingRef = useRef(false)
  const reporterRef = useRef<SavedLinkInteractionReporter>({
    publish: (outcome) => {
      switch (outcome.kind) {
        case "clear-error":
          duplicateLinkIdRef.current = null
          setError(null)
          break
        case "error":
          if (outcome.error.kind !== "duplicate") {
            duplicateLinkIdRef.current = null
          }
          setError(outcome.error)
          break
        case "clear-preview":
          setExtractionPreview(null)
          break
        case "preview":
          setExtractionPreview({ meta: outcome.meta })
          break
        case "selection-required":
          openSelectionDialog(outcome.selection)
          break
        case "selection-closed":
          setSelectionDialogOpen(false)
          break
        case "link-focused":
          highlightLink(outcome.linkId)
          break
        case "view-reset":
          saveInputStore.set("")
          break
        case "links-updated":
          libraryActions.updateLinks(outcome.itemUrl, outcome.links, {
            debugLogEntry: outcome.debugLogEntry,
            selectionFinalized: outcome.selectionFinalized,
          })
          break
        default:
          break
      }
    },
  })

  const offerPluginDomainSuggestion = useCallback(
    async (
      suggestion: PluginDomainSuggestion | undefined
    ): Promise<boolean> => {
      try {
        const offeredSuggestion = await shouldOfferPluginDomainSuggestion(
          suggestion,
          () => client.pluginDomains.list()
        )
        if (offeredSuggestion) {
          setPluginDomainSuggestion(offeredSuggestion)
          return true
        }
      } catch (error_) {
        console.error(error_)
      }
      return false
    },
    []
  )

  const publishSaveIntentError = (
    errorKind: Parameters<typeof getSaveIntentErrorMessage>[0]
  ) => {
    const message = getSaveIntentErrorMessage(errorKind)
    if (!message) {
      return
    }

    reporterRef.current.publish({
      kind: "error",
      error: { kind: "generic", message },
    })
  }

  useEffect(() => {
    for (const completedQueuedItem of links) {
      const extractionState = completedQueuedItem.extractionStatus?.state
      const completedQueuedLinkId = completedQueuedItem.id
      if (
        !completedQueuedLinkId ||
        !pendingQueuedLinkIdsRef.current.has(completedQueuedLinkId) ||
        (extractionState !== "complete" && extractionState !== "failed")
      ) {
        continue
      }

      pendingQueuedLinkIdsRef.current.delete(completedQueuedLinkId)
      reporterRef.current.publish({
        kind: "link-focused",
        linkId: completedQueuedLinkId,
      })
      const failed = extractionState === "failed"
      if (failed) {
        vibrateSaveFailure()
      } else {
        vibrateSaveSuccess()
      }
      const suggestion = failed
        ? createCredentialRequiredSuggestion(completedQueuedItem)
        : createPluginDomainSuggestion(
            parsePluginDomainCandidate(completedQueuedItem.url),
            getLinkViewItemFlatMeta(completedQueuedItem)
          )
      const failureDescription =
        completedQueuedItem.extractionStatus?.error ??
        "Extraction failed. Open the link menu to refresh or remove it."
      void offerPluginDomainSuggestion(
        pluginDomainSuggestion ? undefined : suggestion
      ).then((offered) => {
        if (failed && !offered) {
          showErrorToast({
            title: "Couldn’t load the saved link",
            description: failureDescription,
          })
        }
        return offered
      })
    }
  }, [links, offerPluginDomainSuggestion, pluginDomainSuggestion])

  useEffect(() => {
    const duplicateLinkId = duplicateLinkIdRef.current
    if (
      duplicateLinkId &&
      !links.some(
        (linkItem) => (linkItem.id || linkItem.url) === duplicateLinkId
      )
    ) {
      reporterRef.current.publish({ kind: "clear-error" })
    }
  }, [links])

  const applySaveIntentResult = (
    result: SaveIntentResult
  ): PluginDomainSuggestion | undefined => {
    if ("previewMeta" in result && result.previewMeta) {
      reporterRef.current.publish({ kind: "preview", meta: result.previewMeta })
    }

    switch (result.kind) {
      case "error":
        publishSaveIntentError(result.errorKind)
        reporterRef.current.publish({ kind: "clear-preview" })
        return undefined
      case "duplicate":
        reporterRef.current.publish({
          kind: "error",
          error: { kind: "duplicate" },
        })
        duplicateLinkIdRef.current = result.linkId
        reporterRef.current.publish({
          kind: "link-focused",
          linkId: result.linkId,
        })
        return undefined
      case "selection-required":
        reporterRef.current.publish({
          kind: "selection-required",
          selection: result.selection,
        })
        return result.selection.pluginDomainSuggestion
      case "queued":
        pendingQueuedLinkIdsRef.current.add(result.linkId)
        reporterRef.current.publish({
          kind: "link-focused",
          linkId: result.linkId,
        })
        reporterRef.current.publish({ kind: "view-reset" })
        reporterRef.current.publish({ kind: "clear-preview" })
        return undefined
      case "saved":
        reporterRef.current.publish({
          kind: "link-focused",
          linkId: result.linkId,
        })
        reporterRef.current.publish({ kind: "view-reset" })
        reporterRef.current.publish({ kind: "clear-preview" })
        vibrateSaveSuccess()
        return result.pluginDomainSuggestion
    }
    return undefined
  }

  const applyConfirmSaveIntentResult = (
    result: ConfirmSaveIntentResult
  ): PluginDomainSuggestion | undefined => {
    switch (result.kind) {
      case "error":
        publishSaveIntentError(result.errorKind)
        return undefined
      case "updated":
        reporterRef.current.publish({
          kind: "links-updated",
          itemUrl: result.itemUrl,
          links: result.links,
          selectionFinalized: result.selectionFinalized,
        })
        reporterRef.current.publish({ kind: "selection-closed" })
        reporterRef.current.publish({ kind: "view-reset" })
        vibrateSaveSuccess()
        return result.pluginDomainSuggestion
      case "saved":
        reporterRef.current.publish({ kind: "selection-closed" })
        reporterRef.current.publish({ kind: "view-reset" })
        vibrateSaveSuccess()
        return result.pluginDomainSuggestion
    }
    return undefined
  }

  const handleSave = async (overrideUrl?: string) => {
    if (isSavingRef.current) {
      return
    }
    isSavingRef.current = true
    setIsSaving(true)
    const url = saveInputStore.getSnapshot()

    try {
      if ((overrideUrl ?? url).trim()) {
        vibrateSaveStart()
      }
      reporterRef.current.publish({ kind: "clear-error" })
      reporterRef.current.publish({ kind: "clear-preview" })
      const result = await resolveSaveIntent({
        overrideUrl,
        currentUrl: url,
        links,
        addLink: libraryActions.add,
        enqueueLink: libraryActions.enqueue,
      })
      void offerPluginDomainSuggestion(applySaveIntentResult(result))
    } catch (error_) {
      console.error(error_)
      reporterRef.current.publish({ kind: "clear-preview" })
      showErrorToast({
        title: "Couldn’t save the link",
        description: getLinkErrorMessage(
          error_,
          "Unable to save link. Try again."
        ),
      })
    } finally {
      isSavingRef.current = false
      setIsSaving(false)
    }
  }

  const confirmSelection = async (selectedLinks: Array<ExtractedLink>) => {
    setIsSaving(true)
    try {
      const {
        originalUrl,
        meta,
        existingItemId,
        pluginDomainSuggestion: selectionSuggestion,
      } = selectionDialogStore.getSnapshot()

      const result = await confirmSaveIntent({
        selectedLinks,
        originalUrl,
        meta,
        existingItemId,
        addLink: libraryActions.add,
        pluginDomainSuggestion: selectionSuggestion,
      })
      void offerPluginDomainSuggestion(applyConfirmSaveIntentResult(result))
    } catch (error_) {
      console.error(error_)
      showErrorToast({
        title: "Couldn’t save the selected links",
        description: getLinkErrorMessage(
          error_,
          "Unable to save the selected links. Try again."
        ),
      })
    } finally {
      setIsSaving(false)
    }
  }

  const clearPluginDomainSuggestion = () => {
    if (
      pluginDomainSuggestion &&
      !pluginDomainSuggestion.requiredCredentialKind
    ) {
      dismissPluginDomainSuggestion(pluginDomainSuggestion)
    }
    setPluginDomainSuggestion(null)
  }

  const addSuggestedPluginDomain = async (
    credentials?: PluginDomainCredentials
  ) => {
    if (!pluginDomainSuggestion || isAddingPluginDomain) {
      return
    }

    setIsAddingPluginDomain(true)
    try {
      await client.pluginDomains.create({
        payload: {
          domain: pluginDomainSuggestion.domain,
          pluginServerId: pluginDomainSuggestion.pluginServerId,
          pluginId: pluginDomainSuggestion.pluginId,
          username: credentials?.username ?? pluginDomainSuggestion.username,
          password: credentials?.password ?? pluginDomainSuggestion.password,
        },
      })
      showSuccessToast({
        title: `${pluginDomainSuggestion.pluginName} domain added`,
      })
      clearDismissedPluginDomainSuggestion(pluginDomainSuggestion)
      setPluginDomainSuggestion(null)
      if (pluginDomainSuggestion.retryUrl) {
        void retryExtraction(pluginDomainSuggestion.retryUrl)
      }
    } catch (error_) {
      showErrorToast({
        title: "Couldn’t add the plugin domain",
        description: getLinkErrorMessage(
          error_,
          "Unable to add the plugin domain. Try again."
        ),
      })
    } finally {
      setIsAddingPluginDomain(false)
    }
  }

  return {
    isSaving,
    error,
    setError,
    extractionPreview,
    handleSave,
    confirmSelection,
    pluginDomainDialog: {
      suggestion: pluginDomainSuggestion,
      isAdding: isAddingPluginDomain,
      add: addSuggestedPluginDomain,
      dismiss: clearPluginDomainSuggestion,
    },
  }
}
