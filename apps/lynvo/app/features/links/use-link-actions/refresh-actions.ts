import { useCallback, useMemo } from "react"

import { getLinkViewItemMetadata } from "~/features/links/link-metadata-accessors"
import { isPlayableLinkFresh } from "~/features/links/link-playback-metadata"
import { getSavedLinkRefreshErrorMessage } from "~/features/links/saved-link-interaction"
import type { SavedLinkInteractionReporter } from "~/features/links/saved-link-interaction"
import type {
  ExtractedLink,
  LinkDebugLogEntry,
  LinkListItem,
} from "~/features/links/types"
import type { UpdateLinksOptions } from "~/features/links/use-links"
import { showErrorToast } from "~/lib/toast-notifications"

import type {
  OpenSelectionDialogOptions,
  SoftRefreshOptions,
} from "./action-types"
import {
  expandFolderLink,
  expandMirrorLinks,
  hardRefreshLink,
  softRefreshLink,
} from "./refresh-flow"
import { runAfterSessionIdentity } from "./session-gated-action"

export const useRefreshActions = ({
  links,
  updateLinks,
  appendDebugLog,
  cacheResolvedMirrors,
  openSelectionDialog,
  extractingItems,
  runWithExtractingItem,
  ensureSessionIdentity,
}: {
  links: Array<LinkListItem>
  updateLinks: (
    url: string,
    links: Array<ExtractedLink>,
    options?: UpdateLinksOptions
  ) => void
  appendDebugLog: (url: string, debugLogEntry: LinkDebugLogEntry) => void
  cacheResolvedMirrors: (
    itemUrl: string,
    lazyItemUrl: string,
    mirrors: Array<ExtractedLink>
  ) => void
  openSelectionDialog: (options: OpenSelectionDialogOptions) => void
  extractingItems: Set<string>
  runWithExtractingItem: <T>(
    itemKey: string,
    task: () => Promise<T>
  ) => Promise<T>
  ensureSessionIdentity: () => Promise<boolean>
}) => {
  const reporter = useMemo<SavedLinkInteractionReporter>(
    () => ({
      publish: (outcome) => {
        if (outcome.kind === "selection-required") {
          openSelectionDialog(outcome.selection)
        } else if (outcome.kind === "links-updated") {
          updateLinks(outcome.itemUrl, outcome.links, {
            debugLogEntry: outcome.debugLogEntry,
          })
        } else if (outcome.kind === "refresh-attempt") {
          appendDebugLog(outcome.itemUrl, outcome.debugLogEntry)
        } else if (outcome.kind === "error") {
          showErrorToast({
            title: "Couldn’t refresh the link",
            description: getSavedLinkRefreshErrorMessage(outcome.error),
          })
        }
      },
    }),
    [appendDebugLog, openSelectionDialog, updateLinks]
  )

  const runRefresh = useCallback(
    (
      refresh: (options: SoftRefreshOptions) => Promise<void>,
      itemUrl: string
    ) =>
      runWithExtractingItem(itemUrl, () =>
        runAfterSessionIdentity(ensureSessionIdentity, () =>
          refresh({ itemUrl, links, reporter })
        )
      ),
    [ensureSessionIdentity, links, reporter, runWithExtractingItem]
  )

  const handleSoftRefresh = useCallback(
    (itemUrl: string) => runRefresh(softRefreshLink, itemUrl),
    [runRefresh]
  )

  const handleHardRefresh = useCallback(
    (itemUrl: string) =>
      runRefresh(
        (options) => hardRefreshLink({ ...options, askForSelection: true }),
        itemUrl
      ),
    [runRefresh]
  )

  const handleRetry = useCallback(
    (itemUrl: string) =>
      runRefresh(
        (options) => hardRefreshLink({ ...options, askForSelection: false }),
        itemUrl
      ),
    [runRefresh]
  )

  const handleShowLinks = useCallback(
    async (itemUrl: string) => {
      await handleHardRefresh(itemUrl)
    },
    [handleHardRefresh]
  )

  const handleMirrorExpand = useCallback(
    async (
      itemUrl: string,
      lazyItemUrl: string,
      options?: { bypassCache?: boolean; throwOnError?: boolean }
    ): Promise<Array<ExtractedLink> | null> => {
      if (extractingItems.has(lazyItemUrl)) {
        return null
      }

      const item = links.find((linkItem) => linkItem.url === itemUrl)
      const cachedMirrors =
        item?.kind === "saved"
          ? getLinkViewItemMetadata(item).playback.resolvedMirrors?.[
              lazyItemUrl
            ]
          : undefined
      if (cachedMirrors && !options?.bypassCache) {
        const freshCachedMirrors = cachedMirrors.filter((mirror) =>
          isPlayableLinkFresh(mirror)
        )
        if (freshCachedMirrors.length > 0) {
          return freshCachedMirrors
        }
      }

      return runWithExtractingItem(lazyItemUrl, () =>
        runAfterSessionIdentity(ensureSessionIdentity, async () => {
          const mirrors = await expandMirrorLinks({
            itemUrl,
            lazyItemUrl,
            links,
            reporter,
            throwOnError: options?.throwOnError,
          })
          if (mirrors) {
            cacheResolvedMirrors(itemUrl, lazyItemUrl, mirrors)
          }
          return mirrors
        })
      )
    },
    [
      cacheResolvedMirrors,
      ensureSessionIdentity,
      extractingItems,
      links,
      reporter,
      runWithExtractingItem,
    ]
  )

  const handleExpandFolder = useCallback(
    async (itemUrl: string, linkId: string, linkUrl: string) => {
      if (extractingItems.has(linkUrl)) {
        return null
      }

      return await runWithExtractingItem(linkUrl, () =>
        runAfterSessionIdentity(ensureSessionIdentity, () =>
          expandFolderLink({
            itemUrl,
            linkId,
            linkUrl,
            links,
            reporter,
          })
        )
      )
    },
    [
      ensureSessionIdentity,
      extractingItems,
      links,
      reporter,
      runWithExtractingItem,
    ]
  )

  return {
    handleShowLinks,
    handleExpandFolder,
    handleSoftRefresh,
    handleHardRefresh,
    handleRetry,
    handleMirrorExpand,
  }
}
