import type { MediaArtworkIdentity } from "@lynvo/lynvo-plugin-server/artwork-contracts"
import { SAVED_LINK_BULK_DELETE_LIMIT } from "~shared/api-contracts"

import type { SavedLinkRemovalTarget } from "~/features/links/link-item-actions"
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

import type { LinksActions, UpdateLinksOptions } from "./actions"
import { linksDataApi } from "./api"
import type { SavedLinkApiMetadataOperation } from "./api"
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
import { isTemporaryLinkId } from "./links-store"
import type { LinksStore } from "./links-store"

interface LinkMetadataOperation {
  readonly kind: SavedLinkApiMetadataOperation["kind"]
  readonly linkUrl?: string
  readonly providerId?: number
  readonly title?: string
  readonly year?: number
  readonly mediaKind?: "movie" | "tv"
  readonly lazyItemUrl?: string
  readonly mirrors?: ReadonlyArray<ExtractedLink>
  readonly linkKey?: string
  readonly extractedLinks?: ReadonlyArray<ExtractedLink>
  readonly debugLogEntry?: MetaData
  readonly selectionFinalized?: boolean
}

const toJsonMetadata = (metadata: LinkMetadata): LinkMetadata =>
  linkMetadataSchema.parse(structuredClone(metadata))

const toApiOperation = (
  operation: LinkMetadataOperation,
  expectedExtraction: ReadonlyArray<ExtractedLink> | undefined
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
  readonly store: LinksStore
  readonly runExclusive: <Result>(
    operation: () => Promise<Result>
  ) => Promise<Result>
  readonly onUnsynced: () => void
}

const chunkIds = (
  ids: ReadonlyArray<string>,
  size: number
): ReadonlyArray<ReadonlyArray<string>> => {
  const chunks: Array<Array<string>> = []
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
  onUnsynced,
}: LinksMutationTargets): LinksActions => {
  const removeLinks = async (
    items: ReadonlyArray<SavedLinkRemovalTarget>
  ): Promise<void> => {
    const ids = new Set<string>()
    for (const { url, id } of items) {
      const itemId = store.find(url, id)?.id
      if (itemId && isTemporaryLinkId(itemId)) {
        store.cancelAdd(itemId)
      } else if (itemId) {
        ids.add(itemId)
      }
    }
    const chunks = chunkIds([...ids], SAVED_LINK_BULK_DELETE_LIMIT)
    store.beginRemove([...ids])
    await runExclusive(async () => {
      const deleteFrom = async (index: number): Promise<void> => {
        const chunk = chunks[index]
        if (!chunk) {
          return
        }
        try {
          const result = await linksDataApi.deleteByIds({ ids: chunk })
          if (!result.success) {
            throw new Error("Bulk delete did not complete")
          }
          store.settleRemove(chunk, result.dataVersion)
        } catch (error) {
          store.cancelRemove(chunks.slice(index).flat())
          throw error
        }
        await deleteFrom(index + 1)
      }
      try {
        await deleteFrom(0)
      } finally {
        onUnsynced()
      }
    })
  }

  const remove = async (
    itemUrl: string,
    itemId?: string,
    silent = false
  ): Promise<void> => {
    try {
      await removeLinks([{ url: itemUrl, id: itemId }])
    } catch {
      if (!silent) {
        showErrorToast({
          title: "Couldn’t remove the link",
          description: "The saved link couldn’t be removed. Try again.",
        })
      }
    }
  }

  const removeMany = async (
    items: ReadonlyArray<SavedLinkRemovalTarget>
  ): Promise<void> => {
    try {
      await removeLinks(items)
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
    const temporaryId = store.beginAdd(item)
    try {
      return await runExclusive(async () => {
        const result = await linksDataApi.createOrUpdate({
          operationId: crypto.randomUUID(),
          url: sourceUrl,
          title: item.title ?? targetUrl,
          meta: JSON.stringify(toJsonMetadata(item.metadata)),
          extractionState:
            item.extractionStatus?.state === "queued" ? "queued" : undefined,
        })
        if (!result.id) {
          throw new Error("The save response did not include an ID.")
        }
        store.settleAdd(temporaryId, result.id, result.dataVersion)
        onUnsynced()
        return { kind: "saved", id: result.id }
      })
    } catch (error) {
      store.cancelAdd(temporaryId)
      return failWrite(error)
    }
  }

  const addLink = async (
    targetUrl: string,
    meta?: MetaData,
    extractedLinks?: Array<ExtractedLink>
  ): Promise<LinkWriteResult> => {
    const { item } = buildLinkViewItem({ targetUrl, meta, extractedLinks })
    return await persistLink(targetUrl, item)
  }

  const enqueueLink = async (
    targetUrl: string,
    sourceUrl = targetUrl
  ): Promise<LinkWriteResult> => {
    const { item } = buildQueuedLinkViewItem(targetUrl)
    return await persistLink(targetUrl, item, sourceUrl)
  }

  const runMetadataUpdate = async (
    itemUrl: string,
    metadataOperation: LinkMetadataOperation,
    updateVisibleItem: (item: LinkViewItem) => LinkViewItem
  ): Promise<void> => {
    const item = store.find(itemUrl)
    if (!item?.id || isTemporaryLinkId(item.id)) {
      return
    }
    const { id } = item
    const operation = toApiOperation(
      metadataOperation,
      metadataOperation.kind === "replaceExtraction"
        ? item.metadata.extraction.extractedLinks
        : undefined
    )
    if (!operation) {
      return
    }
    const token = store.beginUpdate(id, updateVisibleItem)
    try {
      await runExclusive(async () => {
        const result = await linksDataApi.applyMetadataOperation({
          operationId: crypto.randomUUID(),
          id,
          operation,
        })
        store.settleUpdate(id, token, result.dataVersion)
      })
    } catch (error) {
      store.cancelUpdate(id, token)
      console.error(error)
    } finally {
      onUnsynced()
    }
  }

  const updateLinks = (
    targetUrl: string,
    links: Array<ExtractedLink>,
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
    mirrors: Array<ExtractedLink>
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
    add: addLink,
    enqueue: enqueueLink,
    updateLinks,
    appendDebugLog,
    markOpened: markLinkAsOpened,
    cacheResolvedMirrors,
    setArtwork,
    removeLink,
  }
}
