import { useCallback, useEffect, useMemo, useRef, useState } from "react"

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
import type {
  ExtractedLink,
  LinkWriteResult,
  MetaData,
  LinkViewItem,
} from "~/features/links/types"
import type { UpdateLinksOptions } from "~/features/links/use-links"
import { client } from "~/lib/api/client"
import { parsePluginDomainCandidate } from "~/lib/plugin-domain"
import type { PluginDomainSuggestion } from "~/lib/plugin-domain"
import { showErrorToast, showSuccessToast } from "~/lib/toast-notifications"
import { getSaveIntentErrorMessage } from "~/lib/user-facing-error"

import type { OpenSelectionDialogOptions } from "./action-types"
import type { SelectionDialogState } from "./interaction-state"
import {
  clearHighlightAfterDelay,
  resetSaveView,
  vibrateSaveFailure,
  vibrateSaveStart,
  vibrateSaveSuccess,
} from "./save-feedback"

export const useSaveActions = ({
  url,
  links,
  addLink,
  enqueueLink,
  updateLinks,
  openSelectionDialog,
  setExtractionPreview,
  closeSelectionDialog,
  selectionDialogState,
  setError,
  setCurrentUrl,
  setHighlightedId,
  retryLink,
}: {
  url: string
  links: Array<LinkViewItem>
  addLink: (
    url: string,
    meta?: MetaData,
    extractedLinks?: Array<ExtractedLink>
  ) => Promise<LinkWriteResult>
  enqueueLink: (
    savedUrl: string,
    sourceUrl?: string
  ) => Promise<LinkWriteResult>
  updateLinks: (
    url: string,
    links: Array<ExtractedLink>,
    options?: UpdateLinksOptions
  ) => void
  openSelectionDialog: (options: OpenSelectionDialogOptions) => void
  setExtractionPreview: (preview: { meta: MetaData } | null) => void
  closeSelectionDialog: () => void
  selectionDialogState: SelectionDialogState
  setError: (error: SavedLinkInteractionError | null) => void
  setCurrentUrl: (url: string) => void
  setHighlightedId: (id: string | null) => void
  retryLink: (url: string) => Promise<void | null>
}) => {
  const [isSaving, setIsSaving] = useState(false)
  const [isAddingPluginDomain, setIsAddingPluginDomain] = useState(false)
  const [pluginDomainSuggestion, setPluginDomainSuggestion] =
    useState<PluginDomainSuggestion | null>(null)
  const initialPendingQueuedLinkIds = useMemo(() => new Set<string>(), [])
  const pendingQueuedLinkIdsRef = useRef(initialPendingQueuedLinkIds)
  // The Saved link a "Link already saved" message points at; the message
  // clears once that link leaves the Library.
  const duplicateLinkIdRef = useRef<string | null>(null)
  const reporter = useMemo<SavedLinkInteractionReporter>(
    () => ({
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
            closeSelectionDialog()
            break
          case "link-focused":
            setHighlightedId(outcome.linkId)
            clearHighlightAfterDelay(setHighlightedId)
            break
          case "view-reset":
            resetSaveView({ setCurrentUrl })
            break
          case "links-updated":
            updateLinks(outcome.itemUrl, outcome.links, {
              debugLogEntry: outcome.debugLogEntry,
              selectionFinalized: outcome.selectionFinalized,
            })
            break
          default:
            break
        }
      },
    }),
    [
      closeSelectionDialog,
      openSelectionDialog,
      setCurrentUrl,
      setError,
      setExtractionPreview,
      setHighlightedId,
      updateLinks,
    ]
  )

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
      } catch (error) {
        console.error(error)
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

    reporter.publish({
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

      // The queue settles asynchronously over realtime, so this moment —
      // not the enqueue — is the save's outcome. Confirm it with the
      // vibration, a fresh card highlight, and on failure a toast, so a
      // queued save can never finish silently.
      reporter.publish({
        kind: "link-focused",
        linkId: completedQueuedLinkId,
      })
      const failed = extractionState === "failed"
      if (failed) {
        vibrateSaveFailure()
      } else {
        vibrateSaveSuccess()
      }
      // Manual mode saves through the queue too; the card surfaces a
      // persistent Choose links action instead of interrupting with a
      // dialog the moment extraction completes. A failure only offers a
      // suggestion when its Plugin needs credentials to load the link.
      const suggestion = failed
        ? createCredentialRequiredSuggestion(completedQueuedItem)
        : createPluginDomainSuggestion(
            parsePluginDomainCandidate(completedQueuedItem.url),
            getLinkViewItemFlatMeta(completedQueuedItem)
          )
      const failureDescription =
        completedQueuedItem.extractionStatus?.error ??
        "Extraction failed. Open the link menu to refresh or remove it."

      // The suggestion state is only set after the awaited availability
      // check inside offerPluginDomainSuggestion, never synchronously.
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
  }, [links, offerPluginDomainSuggestion, pluginDomainSuggestion, reporter])

  useEffect(() => {
    const duplicateLinkId = duplicateLinkIdRef.current
    if (
      duplicateLinkId &&
      !links.some(
        (linkItem) => (linkItem.id || linkItem.url) === duplicateLinkId
      )
    ) {
      reporter.publish({ kind: "clear-error" })
    }
  }, [links, reporter])

  const applySaveIntentResult = (
    result: SaveIntentResult
  ): PluginDomainSuggestion | undefined => {
    if ("previewMeta" in result && result.previewMeta) {
      reporter.publish({ kind: "preview", meta: result.previewMeta })
    }

    switch (result.kind) {
      case "error":
        publishSaveIntentError(result.errorKind)
        reporter.publish({ kind: "clear-preview" })
        return undefined
      case "duplicate":
        reporter.publish({
          kind: "error",
          error: { kind: "duplicate" },
        })
        duplicateLinkIdRef.current = result.linkId
        reporter.publish({ kind: "link-focused", linkId: result.linkId })
        return undefined
      case "selection-required":
        reporter.publish({
          kind: "selection-required",
          selection: result.selection,
        })
        return result.selection.pluginDomainSuggestion
      case "queued":
        pendingQueuedLinkIdsRef.current.add(result.linkId)
        reporter.publish({ kind: "link-focused", linkId: result.linkId })
        reporter.publish({ kind: "view-reset" })
        reporter.publish({ kind: "clear-preview" })
        return undefined
      case "saved":
        reporter.publish({ kind: "link-focused", linkId: result.linkId })
        reporter.publish({ kind: "view-reset" })
        reporter.publish({ kind: "clear-preview" })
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
        reporter.publish({
          kind: "links-updated",
          itemUrl: result.itemUrl,
          links: result.links,
          selectionFinalized: result.selectionFinalized,
        })
        reporter.publish({ kind: "selection-closed" })
        reporter.publish({ kind: "view-reset" })
        vibrateSaveSuccess()
        return result.pluginDomainSuggestion
      case "saved":
        reporter.publish({ kind: "selection-closed" })
        reporter.publish({ kind: "view-reset" })
        vibrateSaveSuccess()
        return result.pluginDomainSuggestion
    }
    return undefined
  }

  const handleSave = async (overrideUrl?: string) => {
    if (isSaving) {
      return
    }
    setIsSaving(true)

    try {
      if ((overrideUrl ?? url).trim()) {
        vibrateSaveStart()
      }
      reporter.publish({ kind: "clear-error" })
      reporter.publish({ kind: "clear-preview" })
      const result = await resolveSaveIntent({
        overrideUrl,
        currentUrl: url,
        links,
        addLink,
        enqueueLink,
      })
      // The suggestion availability check is a follow-up read, not part of
      // the save; awaiting it would keep the save button busy for an extra
      // request. Errors are caught inside offerPluginDomainSuggestion.
      void offerPluginDomainSuggestion(applySaveIntentResult(result))
    } catch (error) {
      console.error(error)
      reporter.publish({ kind: "clear-preview" })
      showErrorToast({
        title: "Couldn’t save the link",
        description: getLinkErrorMessage(
          error,
          "Unable to save link. Try again."
        ),
      })
    } finally {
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
      } = selectionDialogState

      const result = await confirmSaveIntent({
        selectedLinks,
        originalUrl,
        meta,
        existingItemId,
        addLink,
        pluginDomainSuggestion: selectionSuggestion,
      })
      void offerPluginDomainSuggestion(applyConfirmSaveIntentResult(result))
    } catch (error) {
      console.error(error)
      showErrorToast({
        title: "Couldn’t save the selected links",
        description: getLinkErrorMessage(
          error,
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
        void retryLink(pluginDomainSuggestion.retryUrl)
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
      setIsAddingPluginDomain(false)
    }
  }

  return {
    isSaving,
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
