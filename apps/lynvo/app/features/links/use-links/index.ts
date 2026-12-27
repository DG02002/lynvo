import { useMemo, useSyncExternalStore } from "react"

import type { LinkViewItem, SavedLinkListItem } from "~/features/links/types"

import { libraryStore } from "./library"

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

export { useLinkFiles } from "./use-link-files"
export {
  libraryStore,
  loadLinkFiles,
  preloadLinkFiles,
  refreshLibrary,
  restoreLibrary,
  startLibrary,
} from "./library"
export type { LinksActions } from "./actions"
