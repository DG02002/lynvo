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
import type { ExtractedLink } from "~/features/links/types"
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

export const softRefreshLink = async ({
  itemUrl,
  links,
  reporter,
}: SoftRefreshOptions) => {
  const currentItem = links.find((linkItem) => linkItem.url === itemUrl)
  try {
    if (currentItem) {
      const refreshed = await extractionOrchestration.refreshSource(currentItem)
      reporter.publish({
        kind: "links-updated",
        itemUrl,
        links: refreshed.links,
        isIncomplete: refreshed.isIncomplete,
      })
    }
    reporter.publish({ kind: "refresh-succeeded" })
  } catch (error) {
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

  try {
    const { mergedMeta, presentation, isIncomplete } =
      await extractionOrchestration.prepareSource({
        targetUrl: itemUrl,
        links,
        existingMeta: item ? getLinkViewItemFlatMeta(item) : undefined,
      })

    if (presentation.kind === "selectionDialog" && askForSelection) {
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
      reporter.publish({
        kind: "links-updated",
        itemUrl,
        links:
          presentation.kind === "directSave"
            ? [presentation.link]
            : presentation.links,
        isIncomplete,
      })
      reporter.publish({ kind: "refresh-succeeded" })
      return
    }

    const message = "No playable links are available. Try another Source page."
    reportGenericSavedLinkError(reporter, message)
  } catch (error) {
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
      linkId: currentItem.id,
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
