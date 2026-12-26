import type { MediaArtworkIdentity } from "~shared/api-contracts"

import type { ExtractedLink, LinkViewItem } from "./types"

export interface SavedLinkRemovalTarget {
  readonly url: string
  readonly id?: string
}

export interface LinkItemActions {
  play: (target: string | ExtractedLink) => Promise<PlaybackHandoffResult>
  remove: (url: string, id?: string) => void
  removeMany: (items: ReadonlyArray<SavedLinkRemovalTarget>) => Promise<void>
  showLinks: (url: string) => void
  markOpened: (itemUrl: string, linkUrl: string) => void
  removeLink?: (itemUrl: string, linkKey: string, linkUrl: string) => void
  expandFolder: (
    itemUrl: string,
    linkId: string,
    linkUrl: string
  ) => Promise<Array<ExtractedLink> | null>
  softRefresh: (url: string) => void
  hardRefresh: (url: string) => void
  retry: (url: string) => void
  expandMirror: (
    itemUrl: string,
    lazyItemUrl: string,
    options?: { bypassCache?: boolean; throwOnError?: boolean }
  ) => Promise<Array<ExtractedLink> | null>
  /** Opens the link selection dialog to re-choose which links to keep. */
  chooseLinks?: (item: LinkViewItem) => void
  /** Stores the authoritative artwork identity for a saved link. */
  setArtwork?: (itemUrl: string, identity: MediaArtworkIdentity) => void
}
