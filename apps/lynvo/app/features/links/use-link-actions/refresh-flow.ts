import {
  getLinkViewItemExtractedLinks,
  getLinkViewItemFlatMeta,
  getLinkViewItemPluginServerId,
  getLinkViewItemSourceId,
} from "~/features/links/link-metadata-accessors"
import { attachResolvedChildren } from "~/features/links/link-tree-metadata"
import {
  reportGenericSavedLinkError,
  SAVED_LINK_REFRESH_ERROR_MESSAGE,
} from "~/features/links/saved-link-interaction"
import type {
  ExtractedLink,
  LinkDebugLogEntry,
  LinkViewItem,
  MetaData,
} from "~/features/links/types"
import { ApiClientError } from "~/lib/api/client"
import { extractionOrchestration } from "~/lib/extraction/orchestration"
import { getUserFacingErrorMessage } from "~/lib/user-facing-error"

import type {
  FolderExpandOptions,
  MirrorExpandOptions,
  SoftRefreshOptions,
} from "./action-types"

const reportRefreshFailure = (
  reporter: SoftRefreshOptions["reporter"],
  cause: unknown,
  fallbackMessage: string
): void => {
  console.error(cause)
  reportGenericSavedLinkError(
    reporter,
    getUserFacingErrorMessage(cause, fallbackMessage)
  )
}

type RefreshDebugLogDetails = Pick<
  LinkDebugLogEntry,
  "requestId" | "errorCode" | "detail" | "httpStatus"
>

const getRefreshFailureDetails = (cause: unknown): RefreshDebugLogDetails => {
  if (cause instanceof ApiClientError) {
    return {
      requestId: cause.headers.get("x-request-id") ?? undefined,
      errorCode: cause.body?.message ?? cause._tag,
      detail: cause.message,
      httpStatus: cause.status,
    }
  }
  if (cause instanceof Error) {
    return { errorCode: cause.name, detail: cause.message }
  }
  return {
    errorCode: "UNKNOWN_FAILURE",
    detail: "The extraction request failed.",
  }
}

type RefreshDebugLogOptions = {
  item: LinkViewItem
  meta?: MetaData
  outcome: LinkDebugLogEntry["outcome"]
  startedAt: number
  nodeCount?: number
} & RefreshDebugLogDetails

const getNextRefreshAttempt = (item: LinkViewItem): number =>
  Math.max(
    0,
    ...(item.metadata.debugLog ?? []).map((entry) => entry.attempt ?? 0)
  ) + 1

const createRefreshDebugLogEntry = ({
  item,
  meta,
  outcome,
  startedAt,
  nodeCount,
  ...details
}: RefreshDebugLogOptions): LinkDebugLogEntry => {
  const existingMeta = getLinkViewItemFlatMeta(item)
  return {
    at: Date.now(),
    pluginServerId: meta?.pluginServerId ?? existingMeta?.pluginServerId,
    pluginId: meta?.pluginId ?? existingMeta?.pluginId,
    outcome,
    attempt: getNextRefreshAttempt(item),
    durationMs: Math.max(0, Date.now() - startedAt),
    nodeCount,
    ...details,
  }
}

type RefreshAttemptPublicationOptions = Omit<RefreshDebugLogOptions, "item"> & {
  reporter: SoftRefreshOptions["reporter"]
  itemUrl: string
  item: LinkViewItem | undefined
}

const publishRefreshAttempt = ({
  reporter,
  itemUrl,
  item,
  meta,
  outcome,
  startedAt,
  nodeCount,
  ...details
}: RefreshAttemptPublicationOptions): void => {
  if (!item) {
    return
  }
  reporter.publish({
    kind: "refresh-attempt",
    itemUrl,
    debugLogEntry: createRefreshDebugLogEntry({
      item,
      meta,
      outcome,
      startedAt,
      nodeCount,
      ...details,
    }),
  })
}

const publishUpdatedLinks = ({
  reporter,
  itemUrl,
  item,
  links,
  isIncomplete,
  meta,
  startedAt,
}: {
  reporter: SoftRefreshOptions["reporter"]
  itemUrl: string
  item: LinkViewItem | undefined
  links: Array<ExtractedLink>
  isIncomplete?: boolean
  meta?: MetaData
  startedAt: number
}): void => {
  if (!item) {
    return
  }
  reporter.publish({
    kind: "links-updated",
    itemUrl,
    links,
    isIncomplete,
    debugLogEntry: createRefreshDebugLogEntry({
      item,
      meta,
      outcome: "complete",
      startedAt,
      nodeCount: links.length,
    }),
  })
}

const appendRefreshFailureLog = ({
  reporter,
  itemUrl,
  item,
  cause,
  startedAt,
  meta,
}: {
  reporter: SoftRefreshOptions["reporter"]
  itemUrl: string
  item: LinkViewItem | undefined
  cause: unknown
  startedAt: number
  meta?: MetaData
}): void => {
  publishRefreshAttempt({
    reporter,
    itemUrl,
    item,
    meta,
    outcome: "failed",
    startedAt,
    ...getRefreshFailureDetails(cause),
  })
}

export const softRefreshLink = async ({
  itemUrl,
  links,
  reporter,
}: SoftRefreshOptions) => {
  const startedAt = Date.now()
  const currentItem = links.find((linkItem) => linkItem.url === itemUrl)
  try {
    if (currentItem) {
      const refreshed = await extractionOrchestration.refreshSource(currentItem)
      publishUpdatedLinks({
        reporter,
        itemUrl,
        item: currentItem,
        links: refreshed.links,
        isIncomplete: refreshed.isIncomplete,
        startedAt,
      })
    }
    reporter.publish({ kind: "refresh-succeeded" })
  } catch (error) {
    appendRefreshFailureLog({
      reporter,
      itemUrl,
      item: currentItem,
      cause: error,
      startedAt,
    })
    reportRefreshFailure(reporter, error, SAVED_LINK_REFRESH_ERROR_MESSAGE)
  }
}

export const hardRefreshLink = async ({
  itemUrl,
  links,
  reporter,
  askForSelection,
}: SoftRefreshOptions & { askForSelection: boolean }) => {
  const item = links.find((linkItem) => linkItem.url === itemUrl)
  const startedAt = Date.now()

  try {
    const { mergedMeta, presentation, isIncomplete } =
      await extractionOrchestration.prepareSource({
        targetUrl: itemUrl,
        links,
        existingMeta: item ? getLinkViewItemFlatMeta(item) : undefined,
      })

    if (presentation.kind === "selectionDialog" && askForSelection) {
      publishRefreshAttempt({
        reporter,
        itemUrl,
        item,
        meta: mergedMeta,
        outcome: "pending",
        startedAt,
        nodeCount: presentation.links.length,
      })
      reporter.publish({
        kind: "selection-required",
        selection: {
          originalUrl: itemUrl,
          links: presentation.links,
          meta: mergedMeta,
          existingItemId: item?.id,
        },
      })
      return
    }

    if (presentation.kind !== "error") {
      publishUpdatedLinks({
        reporter,
        itemUrl,
        item,
        links:
          presentation.kind === "directSave"
            ? [presentation.link]
            : presentation.links,
        isIncomplete,
        meta: mergedMeta,
        startedAt,
      })
      reporter.publish({ kind: "refresh-succeeded" })
      return
    }

    const message = "No playable links are available. Try another Source page."
    publishRefreshAttempt({
      reporter,
      itemUrl,
      item,
      meta: mergedMeta,
      outcome: "failed",
      startedAt,
      nodeCount: 0,
      errorCode: "EMPTY_RESULT",
      detail: message,
    })
    reportGenericSavedLinkError(reporter, message)
  } catch (error) {
    appendRefreshFailureLog({
      reporter,
      itemUrl,
      item,
      cause: error,
      startedAt,
    })
    reportRefreshFailure(
      reporter,
      error,
      askForSelection
        ? "Link choices couldn’t be loaded. Try again."
        : SAVED_LINK_REFRESH_ERROR_MESSAGE
    )
  }
}

export const expandMirrorLinks = async ({
  itemUrl,
  lazyItemUrl,
  links,
}: MirrorExpandOptions): Promise<Array<ExtractedLink>> => {
  try {
    const item = links.find((linkItem) => linkItem.url === itemUrl)
    return await extractionOrchestration.resolveMirror(item, lazyItemUrl)
  } catch (error) {
    throw new Error(
      getUserFacingErrorMessage(
        error,
        "Playable links couldn’t be loaded. Try again."
      ),
      { cause: error }
    )
  }
}

export const expandFolderLink = async ({
  itemUrl,
  linkId,
  linkUrl,
  links,
  reporter,
}: FolderExpandOptions) => {
  try {
    const currentItem = links.find((linkItem) => linkItem.url === itemUrl)
    if (!currentItem) {
      return null
    }

    const children = await extractionOrchestration.resolveFolder({
      folderUrl: linkUrl,
      pluginServerId: getLinkViewItemPluginServerId(currentItem),
      pluginId: getLinkViewItemSourceId(currentItem),
    })
    reporter.publish({
      kind: "folder-expanded",
      itemUrl,
      linkKey: linkId,
      linkUrl,
      children,
    })
    return attachResolvedChildren({
      links: getLinkViewItemExtractedLinks(currentItem),
      linkId,
      linkUrl,
      resolvedChildren: children,
    })
  } catch (error) {
    reportRefreshFailure(
      reporter,
      error,
      "Playback options couldn’t be loaded. Try again."
    )
    return null
  }
}
