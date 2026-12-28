import { libraryActions } from "~/features/links/library-actions"
import { getLinkViewItemMetadata } from "~/features/links/link-metadata-accessors"
import { keepFreshMirrors } from "~/features/links/link-playback-metadata"
import { getSavedLinkRefreshErrorMessage } from "~/features/links/saved-link-interaction"
import type { SavedLinkInteractionReporter } from "~/features/links/saved-link-interaction"
import type { ExtractedLink } from "~/features/links/types"
import { libraryStore } from "~/features/links/use-links"
import { showErrorToast } from "~/lib/toast-notifications"

import type { SoftRefreshOptions } from "./action-types"
import {
  expandFolderLink,
  expandMirrorLinks,
  hardRefreshLink,
  softRefreshLink,
} from "./refresh-flow"
import {
  isExtractingItem,
  openSelectionDialog,
  runWithExtractingItem,
} from "./stores"

const reporter: SavedLinkInteractionReporter = {
  publish: (outcome) => {
    switch (outcome.kind) {
      case "selection-required":
        openSelectionDialog(outcome.selection)
        break
      case "links-updated":
        libraryActions.change(outcome.itemUrl, {
          kind: "replaceExtraction",
          extractedLinks: outcome.links,
          isIncomplete: outcome.isIncomplete,
        })
        break
      case "folder-expanded":
        libraryActions.change(outcome.itemUrl, {
          kind: "attachFolder",
          linkKey: outcome.linkKey,
          linkUrl: outcome.linkUrl,
          children: outcome.children,
        })
        break
      case "error":
        showErrorToast({
          title: "Couldn’t refresh the link",
          description: getSavedLinkRefreshErrorMessage(outcome.error),
        })
        break
      default:
        break
    }
  },
}

const getLinks = () => libraryStore.getState().items

const runRefresh = (
  refresh: (options: SoftRefreshOptions) => Promise<void>,
  itemUrl: string
): Promise<void> =>
  runWithExtractingItem(itemUrl, () =>
    refresh({ itemUrl, links: getLinks(), reporter })
  )

export const softRefresh = (itemUrl: string): Promise<void> =>
  runRefresh(softRefreshLink, itemUrl)

export const hardRefresh = (itemUrl: string): Promise<void> =>
  runRefresh(
    (options) => hardRefreshLink({ ...options, askForSelection: true }),
    itemUrl
  )

export const retryExtraction = (itemUrl: string): Promise<void> =>
  runRefresh(
    (options) => hardRefreshLink({ ...options, askForSelection: false }),
    itemUrl
  )

const getFreshCachedMirrors = (
  itemUrl: string,
  lazyItemUrl: string
): Array<ExtractedLink> => {
  const item = getLinks().find((link) => link.url === itemUrl)
  const mirrors = item
    ? getLinkViewItemMetadata(item).playback.resolvedMirrors?.[lazyItemUrl]
    : undefined
  return mirrors ? keepFreshMirrors(mirrors) : []
}

const UNUSED_PREFETCH_LIMIT = 3
const FAILED_PREFETCH_MEMORY_MS = 10_000

const pendingMirrors = new Map<string, Promise<Array<ExtractedLink>>>()
const unusedPrefetches = new Set<string>()

const getMirrorKey = (itemUrl: string, lazyItemUrl: string): string =>
  `${itemUrl}\n${lazyItemUrl}`

const resolveMirrors = (
  itemUrl: string,
  lazyItemUrl: string
): Promise<Array<ExtractedLink>> => {
  const key = getMirrorKey(itemUrl, lazyItemUrl)
  const pending = pendingMirrors.get(key)
  if (pending) {
    return pending
  }
  const resolution = expandMirrorLinks({
    itemUrl,
    lazyItemUrl,
    links: getLinks(),
  }).then((mirrors) => {
    libraryActions.change(itemUrl, {
      kind: "cacheMirrors",
      lazyItemUrl,
      mirrors,
    })
    pendingMirrors.delete(key)
    return mirrors
  })
  pendingMirrors.set(key, resolution)
  return resolution
}

export const expandMirror = async (
  itemUrl: string,
  lazyItemUrl: string,
  options: { bypassCache?: boolean; throwOnError?: boolean } = {}
): Promise<Array<ExtractedLink> | null> => {
  unusedPrefetches.clear()
  const key = getMirrorKey(itemUrl, lazyItemUrl)
  if (options.bypassCache) {
    pendingMirrors.delete(key)
  }
  const cachedMirrors = options.bypassCache
    ? []
    : getFreshCachedMirrors(itemUrl, lazyItemUrl)
  if (cachedMirrors.length > 0) {
    return cachedMirrors
  }
  try {
    return await runWithExtractingItem(lazyItemUrl, () =>
      resolveMirrors(itemUrl, lazyItemUrl)
    )
  } catch (error) {
    if (options.throwOnError) {
      throw error
    }
    console.error(error)
    showErrorToast({
      title: "Couldn’t refresh the link",
      description: error instanceof Error ? error.message : undefined,
    })
    return null
  } finally {
    pendingMirrors.delete(key)
  }
}

export const prefetchMirror = (itemUrl: string, lazyItemUrl: string): void => {
  const key = getMirrorKey(itemUrl, lazyItemUrl)
  if (
    unusedPrefetches.has(key) ||
    unusedPrefetches.size >= UNUSED_PREFETCH_LIMIT ||
    getFreshCachedMirrors(itemUrl, lazyItemUrl).length > 0
  ) {
    return
  }
  unusedPrefetches.add(key)
  void resolveMirrors(itemUrl, lazyItemUrl).catch(() => {
    setTimeout(() => pendingMirrors.delete(key), FAILED_PREFETCH_MEMORY_MS)
  })
}

export const expandFolder = async (
  itemUrl: string,
  linkId: string,
  linkUrl: string
): Promise<Array<ExtractedLink> | null> =>
  isExtractingItem(linkUrl)
    ? null
    : await runWithExtractingItem(linkUrl, () =>
        expandFolderLink({
          itemUrl,
          linkId,
          linkUrl,
          links: getLinks(),
          reporter,
        })
      )
