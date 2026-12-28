import type { JsonValue } from "@dg02002/lynvo-plugin-server-protocol"
import { expect, it } from "vitest"
import { getFolderCollectionMembers } from "~shared/folder-media-identity"

import { getRowSourceName } from "~/components/save-list/save-list-browser-model"
import { getSharedSeasonIdentity } from "~/features/links/link-card"
import { getCollectionSearchQueries } from "~/features/links/media-artwork/collection-search-queries"
import { getGalleryGroups } from "~/features/links/media-artwork/gallery-grouping"
import {
  getArtworkTitle,
  getCollectionArtworkRequest,
  getListingContextName,
  getMediaArtworkRequest,
  getMediaDisplayTitle,
  getMediaEpisodeDisplayTitle,
  getShowFolderArtworkRequest,
  getShowFolderName,
  hasEpisodeMarker,
  isEpisodeFileListing,
  isEpisodeOnlyListing,
  isShowSeasonListing,
  isArtworkCertain,
} from "~/features/links/media-artwork/media-artwork-identity"
import type { LinkListItem } from "~/features/links/types"

import { readFixtures, toPlainJson } from "./support/fixtures"

const functions = {
  getRowSourceName,
  isArtworkCertain,
  getShowFolderName,
  getArtworkTitle,
  getListingContextName,
  getCollectionArtworkRequest,
  getMediaArtworkRequest,
  getMediaDisplayTitle,
  getMediaEpisodeDisplayTitle,
  getShowFolderArtworkRequest,
  hasEpisodeMarker,
  isEpisodeFileListing,
  isEpisodeOnlyListing,
  isShowSeasonListing,
  getCollectionSearchQueries,
  getFolderCollectionMembers,
  getSharedSeasonIdentity,
  getGalleryGroups: (items: Array<LinkListItem>) =>
    getGalleryGroups(items).map(({ items: grouped, ...group }) =>
      Object.assign(group, { itemIds: grouped.map(({ id }) => id) })
    ),
}

interface GalleryFixture {
  readonly name: string
  readonly fn: keyof typeof functions
  readonly args: Array<never>
  readonly result: JsonValue
}

it.each(readFixtures<GalleryFixture>("gallery"))(
  "$fn $name",
  ({ fn, args, result }) => {
    const run: (
      ...input: Array<never>
    ) => object | string | boolean | undefined = functions[fn]
    expect(toPlainJson(run(...args))).toEqual(result)
  }
)
