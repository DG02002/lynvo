import { useMemo, useSyncExternalStore } from "react"
import type { LinkDebugLogEntry } from "~shared/link-debug-log"

import type { LinkViewItem, SavedLinkListItem } from "~/features/links/types"

import { linksDataApi } from "./api"
import { libraryStore } from "./library"
import { isTemporaryLinkId } from "./links-store"

const listItems = new WeakMap<LinkViewItem, SavedLinkListItem>()

const toSavedLinkListItem = (item: LinkViewItem): SavedLinkListItem => {
  const known = listItems.get(item)
  if (known) {
    return known
  }
  const listItem: SavedLinkListItem = { ...item, kind: "saved" }
  listItems.set(item, listItem)
  return listItem
}

export const useLinks = () => {
  const { items, isLoaded } = useSyncExternalStore(
    libraryStore.subscribe,
    libraryStore.getState,
    libraryStore.getState
  )
  const links = useMemo(() => items.map(toSavedLinkListItem), [items])
  return { links, isLoading: !isLoaded }
}

export const readLinkAttempts = async ({
  id,
}: LinkViewItem): Promise<ReadonlyArray<LinkDebugLogEntry>> =>
  id === undefined || isTemporaryLinkId(id)
    ? []
    : await linksDataApi.readDebugLog(id).catch(() => [])

export { useLinkFiles } from "./use-link-files"
export {
  libraryStore,
  loadLinkFiles,
  preloadFolderItem,
  refreshLibrary,
  restoreLibrary,
  startLibrary,
} from "./library"
export type { LinksActions } from "./actions"
