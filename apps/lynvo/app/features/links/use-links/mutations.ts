import { SAVED_LINK_BULK_DELETE_LIMIT } from "~shared/api-contracts"
import type { LinkOperation } from "~shared/link-operations"

import type { SavedLinkRemovalTarget } from "~/features/links/link-item-actions"
import { applyLinkOperation } from "~/features/links/link-operations"
import { linkMetadataSchema } from "~/features/links/storage-schemas"
import type {
  ExtractedLink,
  LinkMetadata,
  LinkWriteResult,
  LinkViewItem,
  MetaData,
} from "~/features/links/types"
import { createUuid } from "~/lib/create-uuid"
import { showErrorToast } from "~/lib/toast-notifications"

import type { LinksActions } from "./actions"
import { linksDataApi } from "./api"
import {
  buildLinkViewItem,
  buildQueuedLinkViewItem,
  showSaveError,
} from "./link-add"
import { isTemporaryLinkId } from "./links-store"
import type { LinksStore } from "./links-store"

const toJsonMetadata = (metadata: LinkMetadata): LinkMetadata =>
  linkMetadataSchema.parse(structuredClone(metadata))

const applyToItem = (
  item: LinkViewItem,
  operation: LinkOperation
): LinkViewItem => {
  const metadata = applyLinkOperation(item.metadata, operation, Date.now())
  switch (operation.kind) {
    case "setArtwork":
      return item
    case "replaceExtraction":
      return {
        ...item,
        metadata,
        card: undefined,
        isMissingFiles: false,
        extractionStatus: { state: "complete" },
      }
    default:
      return { ...item, metadata }
  }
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
          operationId: createUuid(),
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

  const change = async (
    itemUrl: string,
    operation: LinkOperation
  ): Promise<void> => {
    const id = store.find(itemUrl)?.id
    if (!id || isTemporaryLinkId(id)) {
      return
    }
    const token = store.beginUpdate(id, (item) => applyToItem(item, operation))
    try {
      await runExclusive(async () => {
        const result = await linksDataApi.applyOperation({
          operationId: createUuid(),
          id,
          operation,
        })
        store.settleUpdate(id, token, result.dataVersion)
      })
    } catch (error) {
      store.cancelUpdate(id, token)
      showErrorToast({
        title: "Couldn’t update this link",
        description: "Check the connection, then try again.",
      })
      console.error(error)
    } finally {
      onUnsynced()
    }
  }

  return {
    remove,
    removeMany,
    add: addLink,
    enqueue: enqueueLink,
    change: (itemUrl, operation) => void change(itemUrl, operation),
  }
}
