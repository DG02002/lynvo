import type { MediaArtworkIdentity } from "@lynvo/lynvo-plugin-server/artwork-contracts"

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
  removeLinks?: (itemUrl: string, linkKeys: Iterable<string>) => void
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
  prefetchMirror?: (itemUrl: string, lazyItemUrl: string) => void
  preloadFolder?: (item: LinkViewItem) => Promise<LinkViewItem | undefined>
  setArtwork?: (itemUrl: string, identity: MediaArtworkIdentity) => void
}
