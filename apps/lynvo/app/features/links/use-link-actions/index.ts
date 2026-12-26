import { useCallback, useEffect, useState } from "react"

import type { LinkItemActions } from "~/features/links/link-item-actions"
import {
  getLinkViewItemExtractedLinks,
  getLinkViewItemFlatMeta,
} from "~/features/links/link-metadata-accessors"
import { attachResolvedChildren } from "~/features/links/link-tree-metadata"
import type { SavedLinkInteractionError } from "~/features/links/saved-link-interaction"
import type { LinkListItem, LinkViewItem } from "~/features/links/types"
import { extractionOrchestration } from "~/lib/extraction/orchestration"
import { showErrorToast } from "~/lib/toast-notifications"
import { useEnsureSessionIdentity } from "~/root/identity-synchronizer"

import type { LinksActions } from "../use-links/actions"
import type { ExtractionPreview } from "./action-types"
import { getExtractionErrorMessage } from "./extraction-error-message"
import {
  useExtractingItems,
  useOpeningState,
  useSelectionDialog,
} from "./interaction-state"
import { usePlaybackActions } from "./playback-actions"
import { useRefreshActions } from "./refresh-actions"
import { useSaveActions } from "./save-actions"
import { runAfterSessionIdentity } from "./session-gated-action"

interface UseLinkActionsProps {
  links: Array<LinkListItem>
  linkActions: LinksActions
  setHighlightedId: (id: string | null) => void
}

export function useLinkActions({
  links,
  linkActions,
  setHighlightedId,
}: UseLinkActionsProps) {
  const [url, setUrl] = useState("")
  useEffect(() => {
    const applyShare = () => {
      try {
        let params = new URLSearchParams(window.location.hash.slice(1))
        if (window.location.hash === "#pending-share") {
          const pending = new URLSearchParams(
            sessionStorage.getItem("lynvo:pending-share") ?? ""
          )
          sessionStorage.removeItem("lynvo:pending-share")
          if (!(Number(pending.get("expires")) > Date.now())) {
            return
          }
          params = new URLSearchParams(pending.get("hash") ?? "")
        }
        const shared = params.get("share")
        if (!shared || shared.length > 4096 || !/^https?:\/\//i.test(shared)) {
          return
        }
        setUrl(new URL(shared).href)
        window.history.replaceState(
          window.history.state,
          "",
          window.location.pathname + window.location.search
        )
      } catch {
        return
      }
    }
    applyShare()
    window.addEventListener("hashchange", applyShare)
    return () => window.removeEventListener("hashchange", applyShare)
  }, [])
  const [error, setError] = useState<SavedLinkInteractionError | null>(null)
  const [extractionPreview, setExtractionPreview] =
    useState<ExtractionPreview | null>(null)
  const savedLinks = links.filter((item) => item.kind === "saved")

  const {
    selectionDialogState,
    setSelectionDialogState,
    openSelectionDialog,
    closeSelectionDialog,
  } = useSelectionDialog()
  const { isOpening, setIsOpening, isOpeningRef, resetOpeningWhenReady } =
    useOpeningState()
  const { extractingItems, runWithExtractingItem } = useExtractingItems()
  const ensureSessionIdentity = useEnsureSessionIdentity()
  const { handleLinkClick } = usePlaybackActions({
    isOpeningRef,
    setIsOpening,
    resetOpeningWhenReady,
  })
  const {
    handleShowLinks,
    handleExpandFolder,
    handleSoftRefresh,
    handleHardRefresh,
    handleRetry,
    handleMirrorExpand,
  } = useRefreshActions({
    links: savedLinks,
    updateLinks: linkActions.updateLinks,
    appendDebugLog: linkActions.appendDebugLog,
    cacheResolvedMirrors: linkActions.cacheResolvedMirrors,
    openSelectionDialog,
    extractingItems,
    runWithExtractingItem,
    ensureSessionIdentity,
  })
  const handleChooseLinks = useCallback(
    (item: LinkViewItem) => {
      const extractedLinks = getLinkViewItemExtractedLinks(item)
      if (extractedLinks.length < 2) {
        return
      }
      openSelectionDialog({
        originalUrl: item.url,
        links: extractedLinks,
        meta: getLinkViewItemFlatMeta(item),
        existingItemId: item.id,
      })
    },
    [openSelectionDialog]
  )

  const linkItemActions: LinkItemActions = {
    play: handleLinkClick,
    showLinks: (targetUrl) => void handleShowLinks(targetUrl),
    remove: (targetUrl, id) => void linkActions.remove(targetUrl, id),
    removeMany: linkActions.removeMany,
    markOpened: linkActions.markOpened,
    removeLink: linkActions.removeLink,
    expandFolder: handleExpandFolder,
    softRefresh: (targetUrl) => void handleSoftRefresh(targetUrl),
    hardRefresh: (targetUrl) => void handleHardRefresh(targetUrl),
    retry: (targetUrl) => void handleRetry(targetUrl),
    expandMirror: handleMirrorExpand,
    chooseLinks: handleChooseLinks,
    setArtwork: linkActions.setArtwork,
  }
  const { isSaving, handleSave, confirmSelection, pluginDomainDialog } =
    useSaveActions({
      url,
      links: savedLinks,
      addLink: linkActions.add,
      enqueueLink: linkActions.enqueue,
      updateLinks: linkActions.updateLinks,
      openSelectionDialog,
      setExtractionPreview,
      closeSelectionDialog,
      selectionDialogState,
      setError,
      setCurrentUrl: setUrl,
      setHighlightedId,
      retryLink: handleRetry,
    })

  const expandSelectionFolder = useCallback(
    async (linkId: string, linkUrl: string) => {
      try {
        const resolvedChildren = await runAfterSessionIdentity(
          ensureSessionIdentity,
          () =>
            extractionOrchestration.resolveFolder({
              folderUrl: linkUrl,
              pluginServerId: selectionDialogState.meta.pluginServerId,
              pluginId: selectionDialogState.meta.pluginId,
            })
        )
        if (resolvedChildren === null) {
          return null
        }
        setSelectionDialogState((currentState) =>
          currentState.originalUrl === selectionDialogState.originalUrl
            ? {
                ...currentState,
                links: attachResolvedChildren({
                  links: currentState.links,
                  linkId,
                  linkUrl,
                  resolvedChildren,
                }),
              }
            : currentState
        )
        return resolvedChildren
      } catch (caughtError) {
        console.error(caughtError)
        showErrorToast({
          title: "The folder couldn’t be opened",
          description: getExtractionErrorMessage(caughtError, "Try again."),
        })
        return null
      }
    },
    [
      selectionDialogState.meta.pluginId,
      selectionDialogState.meta.pluginServerId,
      selectionDialogState.originalUrl,
      ensureSessionIdentity,
      setSelectionDialogState,
    ]
  )

  return {
    input: {
      url,
      setUrl,
      error,
      setError,
      extractionPreview,
      handleSave,
    },
    isSaving,
    isOpening,
    extractingItems,
    linkItemActions,
    selectionDialog: {
      state: selectionDialogState,
      setOpen: (open: boolean) =>
        setSelectionDialogState((prev) => ({ ...prev, open })),
      display: {
        pluginIcon:
          selectionDialogState.meta?.sourceIconUrl ||
          selectionDialogState.meta?.pluginIcon,
        pluginName:
          selectionDialogState.meta?.sourceName ||
          selectionDialogState.meta?.pluginName,
        pageTitle:
          selectionDialogState.meta?.pageTitle ||
          selectionDialogState.meta?.filename,
        audioInfo: selectionDialogState.meta?.audio,
      },
      confirmSelection,
      expandFolder: expandSelectionFolder,
    },
    pluginDomainDialog,
  }
}

export type { ExtractionPreview } from "./action-types"
