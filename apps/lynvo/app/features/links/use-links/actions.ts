import type { MediaArtworkIdentity } from "~shared/api-contracts"

import type { SavedLinkRemovalTarget } from "~/features/links/link-item-actions"
import type {
  ExtractedLink,
  LinkDebugLogEntry,
  LinkWriteResult,
  MetaData,
} from "~/features/links/types"

export interface UpdateLinksOptions {
  debugLogEntry?: LinkDebugLogEntry
  /** True when the links came from a confirmed selection-dialog choice. */
  selectionFinalized?: boolean
}

export interface LinksActions {
  add: (
    url: string,
    meta?: MetaData,
    extractedLinks?: Array<ExtractedLink>
  ) => Promise<LinkWriteResult>
  enqueue: (url: string, sourceUrl?: string) => Promise<LinkWriteResult>
  remove: (url: string, id?: string, silent?: boolean) => Promise<void>
  removeMany: (items: ReadonlyArray<SavedLinkRemovalTarget>) => Promise<void>
  updateLinks: (
    url: string,
    links: Array<ExtractedLink>,
    options?: UpdateLinksOptions
  ) => void
  appendDebugLog: (url: string, debugLogEntry: LinkDebugLogEntry) => void
  markOpened: (itemUrl: string, linkUrl: string) => void
  cacheResolvedMirrors: (
    itemUrl: string,
    lazyItemUrl: string,
    mirrors: Array<ExtractedLink>
  ) => void
  removeLink: (itemUrl: string, linkKey: string, linkUrl: string) => void
  setArtwork: (itemUrl: string, identity: MediaArtworkIdentity) => void
}
