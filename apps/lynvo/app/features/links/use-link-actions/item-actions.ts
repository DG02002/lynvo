import type { LinkItemActions } from "~/features/links/link-item-actions"
import {
  getLinkViewItemExtractedLinks,
  getLinkViewItemFlatMeta,
} from "~/features/links/link-metadata-accessors"
import { libraryActions } from "~/features/links/use-links"

import { playLink } from "./playback-actions"
import {
  expandFolder,
  expandMirror,
  hardRefresh,
  prefetchMirror,
  retryExtraction,
  softRefresh,
} from "./refresh-actions"
import { openSelectionDialog } from "./stores"

export const linkItemActions: LinkItemActions = {
  play: playLink,
  showLinks: (url) => void hardRefresh(url),
  remove: (url, id) => void libraryActions.remove(url, id),
  removeMany: libraryActions.removeMany,
  markOpened: libraryActions.markOpened,
  removeLink: libraryActions.removeLink,
  expandFolder,
  softRefresh: (url) => void softRefresh(url),
  hardRefresh: (url) => void hardRefresh(url),
  retry: (url) => void retryExtraction(url),
  expandMirror,
  prefetchMirror,
  chooseLinks: (item) => {
    const links = getLinkViewItemExtractedLinks(item)
    if (links.length >= 2) {
      openSelectionDialog({
        originalUrl: item.url,
        links,
        meta: getLinkViewItemFlatMeta(item),
        existingItemId: item.id,
      })
    }
  },
  setArtwork: libraryActions.setArtwork,
}
