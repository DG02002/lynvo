import type { MediaArtworkRequest } from "@lynvo/lynvo-plugin-server/artwork-contracts"

import type { LinkListItem } from "../types"

export interface GalleryGroup {
  readonly key: string
  readonly displayTitle: string
  readonly artworkRequest?: MediaArtworkRequest
  readonly lastAddedAt: number
  readonly items: ReadonlyArray<LinkListItem>
}

declare global {
  interface SharedSeasonIdentity {
    readonly requestTitle: string
    readonly normalizedTitle: string
    readonly year?: number
    readonly seasonNumber: number
    readonly displayTitle: string
  }
}
