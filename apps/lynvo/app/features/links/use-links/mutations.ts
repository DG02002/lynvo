import { Schema } from "effect"
import {
  type MediaArtworkIdentity,
  SAVED_LINK_BULK_DELETE_LIMIT,
} from "~shared/api-contracts"

import { getLinkViewItemMetadata } from "~/features/links/link-metadata-accessors"
import { withResolvedMirrors } from "~/features/links/link-playback-metadata"
import { removeLinkFromTree } from "~/features/links/link-tree-metadata"
import { linkMetadataSchema } from "~/features/links/storage-schemas"
import type {
  ExtractedLink,
  LinkDebugLogEntry,
  LinkMetadata,
  LinkWriteResult,
  LinkViewItem,
  MetaData,
} from "~/features/links/types"
import { showErrorToast } from "~/lib/toast-notifications"

import type { UpdateLinksOptions } from "./actions"
import { linksDataApi, type SavedLinkApiMetadataOperation } from "./api"
import {
  buildLinkViewItem,
  buildQueuedLinkViewItem,
  showSaveError,
} from "./link-add"
import {
  createUpdatedItemFromMetadata,
  createUpdatedItemWithDebugLog,
  createUpdatedItemWithLinks,
} from "./link-items"
import { createOpenedLinkItem } from "./link-playback"
import { isTemporaryLinkId, type LinksSnapshotStore } from "./links-store"

const toJsonMetadata = (metadata: LinkMetadata): LinkMetadata =>
  Schema.decodeUnknownSync(linkMetadataSchema)(
    JSON.parse(JSON.stringify(metadata))
  )

const toApiOperation = (
  operation: LinkMetadataOperation,
  expectedExtraction: readonly ExtractedLink[] | undefined
): SavedLinkApiMetadataOperation | undefined => {
  switch (operation.kind) {
    case "markOpened": {
      const { linkUrl } = operation
      return linkUrl ? { kind: "markOpened", linkUrl } : undefined
    }
    case "setArtwork": {
      const { providerId, title, year, mediaKind } = operation
      return providerId !== undefined && title !== undefined
        ? { kind: "setArtwork", providerId, title, year, mediaKind }
        : undefined
    }
    case "cacheMirrors": {
      const { lazyItemUrl, mirrors } = operation
      return lazyItemUrl && mirrors
        ? {
            kind: "cacheMirrors",
            lazyItemUrl,
            mirrorsJson: JSON.stringify(mirrors),
          }
        : undefined
    }
    case "removeExtractedLink": {
      const { linkKey, linkUrl } = operation
      return linkKey && linkUrl
        ? { kind: "removeExtractedLink", linkKey, linkUrl }
        : undefined
    }
    case "replaceExtraction": {
      const { extractedLinks, debugLogEntry, selectionFinalized } = operation
      return extractedLinks && expectedExtraction
        ? {
            kind: "replaceExtraction",
            expectedExtractionJson: JSON.stringify(expectedExtraction),
            extractedLinksJson: JSON.stringify(extractedLinks),
            debugLogEntryJson: debugLogEntry
              ? JSON.stringify(debugLogEntry)
              : undefined,
            selectionFinalized: selectionFinalized === true,
          }
        : undefined
    }
    case "appendDebugLog": {
      return operation.debugLogEntry
        ? {
            kind: "appendDebugLog",
            debugLogEntryJson: JSON.stringify(operation.debugLogEntry),
          }
        : undefined
    }
  }
  return undefined
}

export interface LinksMutationTargets {
  readonly store: LinksSnapshotStore
  readonly runExclusive: <Result>(
    operation: () => Promise<Result>
  ) => Promise<Result>
  readonly onSettled: (dataVersion?: number) => void
}

const chunkIds = (
  ids: readonly string[],
  size: number
): readonly (readonly string[])[] => {
  const chunks: string[][] = []
  for (let index = 0; index < ids.length; index += size) {
    chunks.push(ids.slice(index, index + size))
  }
  return chunks
}

const failWrite = (cause: unknown): LinkWriteResult => {
  showSaveError(cause)
  return { kind: "failed", cause }
}

export const createLinksMutations = ({
  store,
  runExclusive,
  onSettled,
}: LinksMutationTargets) => {
  const settleAndRefetch = (dataVersion?: number) => {
    onSettled(dataVersion)
  }

  const remove = async (
    itemUrl: string,
    itemId?: string,
    silent = false
  ): Promise<void> => {
    try {
      await runExclusive(async () => {
        const item = store.findVisibleItemByUrl(itemUrl, itemId)
        if (!item?.id) {
          return
        }
        if (isTemporaryLinkId(item.id)) {
          store.discardPendingAdd(item.id)
          return
        }
        if (!store.beginRemove(item.id)) {
          return
        }
        try {
          const result = await linksDataApi.deleteById({ id: item.id })
          settleAndRefetch(result.dataVersion)
        } catch (error) {
          settleAndRefetch()
          throw error
        }
      })
    } catch {
      if (!silent) {
        showErrorToast({
          title: "Couldn’t remove the link",
          description: "The saved link couldn’t be removed. Try again.",
        })
      }
    }
  }

  // Hides every item before the request queue is entered, so a group disappears
  // at once instead of one item per serial round trip.
  const removeMany = async (
    items: readonly { readonly url: string; readonly id?: string }[]
  ): Promise<void> => {
    const candidateIds = new Set<string>()
    for (const { url, id } of items) {
      const item = store.findVisibleItemByUrl(url, id)
      if (!item?.id) {
        continue
      }
      if (isTemporaryLinkId(item.id)) {
        store.discardPendingAdd(item.id)
        continue
      }
      candidateIds.add(item.id)
    }
    // Chunks are deleted one data version apart, so a chunk's removal must not
    // settle until its own write lands; an earlier chunk's refetch would otherwise
    // reveal the later chunks again.
    const chunks = chunkIds([...candidateIds], SAVED_LINK_BULK_DELETE_LIMIT)
      .map((chunk, chunkIndex) =>
        chunk.filter((id) => store.beginRemove(id, chunkIndex + 1))
      )
      .filter((chunk) => chunk.length > 0)
    if (chunks.length === 0) {
      return
    }
    try {
      await runExclusive(async () => {
        let lastVersion: number | undefined
        for (const [chunkIndex, chunk] of chunks.entries()) {
          try {
            // SAFETY: Chunks run sequentially so each delete's data version settles in order.
            // oxlint-disable-next-line eslint/no-await-in-loop
            const result = await linksDataApi.deleteByIds({ ids: chunk })
            if (!result.success) {
              throw new Error("Bulk delete did not complete")
            }
            lastVersion = result.dataVersion
          } catch (error) {
            store.cancelRemove(chunks.slice(chunkIndex).flat())
            settleAndRefetch()
            throw error
          }
        }
        settleAndRefetch(lastVersion)
      })
    } catch {
      showErrorToast({
        title: "Couldn’t remove the links",
        description: "Some saved links couldn’t be removed. Try again.",
      })
    }
  }

  const persistLink = async (
    targetUrl: string,
    item: LinkViewItem,
    sourceUrl = targetUrl
  ): Promise<LinkWriteResult> => {
    try {
      return await runExclusive(async () => {
        const temporaryItem = store.beginAdd(item)
        try {
          const result = await linksDataApi.createOrUpdate({
            operationId: crypto.randomUUID(),
            url: sourceUrl,
            title: temporaryItem.title ?? targetUrl,
            meta: JSON.stringify(toJsonMetadata(temporaryItem.metadata)),
            extractionState:
              temporaryItem.extractionStatus?.state === "queued"
                ? "queued"
                : undefined,
          })
          if (!result.id) {
            store.discardPendingAdd(temporaryItem.id)
            settleAndRefetch(result.dataVersion)
            return failWrite(
              new Error("The save response did not include an ID.")
            )
          }
          store.settleAdd(temporaryItem.id, result.id, result.dataVersion)
          settleAndRefetch(result.dataVersion)
          return { kind: "saved", id: result.id }
        } catch (error) {
          store.discardPendingAdd(temporaryItem.id)
          settleAndRefetch()
          throw error
        }
      })
    } catch (error) {
      return failWrite(error)
    }
  }

  const addLink = async (
    targetUrl: string,
    meta?: MetaData,
    extractedLinks?: ExtractedLink[]
  ): Promise<LinkWriteResult> => {
    try {
      const { item } = await buildLinkViewItem({
        targetUrl,
        meta,
        extractedLinks,
      })
      return await persistLink(targetUrl, item)
    } catch (error) {
      return failWrite(error)
    }
  }

  const enqueueLink = async (
    targetUrl: string,
    sourceUrl = targetUrl
  ): Promise<LinkWriteResult> => {
    try {
      const { item } = await buildQueuedLinkViewItem(targetUrl)
      return await persistLink(targetUrl, item, sourceUrl)
    } catch (error) {
      return failWrite(error)
    }
  }

  const runMetadataUpdate = async (
    itemUrl: string,
    metadataOperation: LinkMetadataOperation,
    updateVisibleItem: (item: LinkViewItem) => LinkViewItem
  ): Promise<void> => {
    await runExclusive(async () => {
      const currentItem = store.findVisibleItemByUrl(itemUrl)
      if (!currentItem?.id || isTemporaryLinkId(currentItem.id)) {
        return
      }
      const expectedExtraction =
        metadataOperation.kind === "replaceExtraction"
          ? currentItem.metadata.extraction.extractedLinks
          : undefined
      const updatedItem = store.beginUpdate(currentItem.id, updateVisibleItem)
      if (!updatedItem) {
        return
      }
      const apiOperation = toApiOperation(metadataOperation, expectedExtraction)
      if (!apiOperation) {
        settleAndRefetch()
        return
      }
      try {
        const result = await linksDataApi.applyMetadataOperation({
          operationId: crypto.randomUUID(),
          id: currentItem.id,
          operation: apiOperation,
        })
        settleAndRefetch(result.dataVersion)
      } catch (error) {
        settleAndRefetch()
        throw error
      }
    }).catch((error) => console.error(error))
  }

  const updateLinks = (
    targetUrl: string,
    links: ExtractedLink[],
    { debugLogEntry, selectionFinalized }: UpdateLinksOptions = {}
  ): void => {
    void runMetadataUpdate(
      targetUrl,
      {
        kind: "replaceExtraction",
        extractedLinks: links,
        debugLogEntry,
        selectionFinalized,
      },
      (item) =>
        createUpdatedItemWithLinks({
          item,
          links,
          debugLogEntry,
          selectionFinalized,
        })
    )
  }

  const appendDebugLog = (
    targetUrl: string,
    debugLogEntry: LinkDebugLogEntry
  ): void => {
    void runMetadataUpdate(
      targetUrl,
      { kind: "appendDebugLog", debugLogEntry },
      (item) => createUpdatedItemWithDebugLog(item, debugLogEntry)
    )
  }

  const markLinkAsOpened = (itemUrl: string, linkUrl: string): void => {
    void runMetadataUpdate(itemUrl, { kind: "markOpened", linkUrl }, (item) =>
      createOpenedLinkItem(item, linkUrl)
    )
  }

  const cacheResolvedMirrors = (
    itemUrl: string,
    lazyItemUrl: string,
    mirrors: ExtractedLink[]
  ): void => {
    void runMetadataUpdate(
      itemUrl,
      { kind: "cacheMirrors", lazyItemUrl, mirrors },
      (item) =>
        createUpdatedItemFromMetadata(
          item,
          withResolvedMirrors(
            getLinkViewItemMetadata(item),
            lazyItemUrl,
            mirrors
          )
        )
    )
  }

  const setArtwork = (
    itemUrl: string,
    identity: MediaArtworkIdentity
  ): void => {
    const operation: LinkMetadataOperation = {
      kind: "setArtwork",
      providerId: identity.providerId,
      title: identity.title,
      year: identity.year,
      mediaKind: identity.mediaKind,
    }
    void runMetadataUpdate(itemUrl, operation, (item) => item)
  }

  const removeLink = (
    itemUrl: string,
    linkKey: string,
    linkUrl: string
  ): void => {
    void runMetadataUpdate(
      itemUrl,
      { kind: "removeExtractedLink", linkKey, linkUrl },
      (item) => {
        const metadata = getLinkViewItemMetadata(item)
        return createUpdatedItemFromMetadata(item, {
          ...metadata,
          extraction: {
            ...metadata.extraction,
            extractedLinks: removeLinkFromTree(
              metadata.extraction.extractedLinks,
              linkKey
            ),
          },
          playback: {
            ...metadata.playback,
            openedUrls: metadata.playback.openedUrls.filter(
              (openedUrl) => openedUrl !== linkUrl
            ),
          },
        })
      }
    )
  }

  return {
    remove,
    removeMany,
    addLink,
    enqueueLink,
    updateLinks,
    appendDebugLog,
    markLinkAsOpened,
    cacheResolvedMirrors,
    setArtwork,
    removeLink,
  }
}
