import type { MediaArtworkRequest } from "@lynvo/lynvo-plugin-server/artwork-contracts"

import { getEpisodeListing } from "~/features/links/episode-listing"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { toLinkViewModel } from "~/features/links/link-view-models"
import {
  getKnownMediaArtwork,
  getMediaArtworkRequest,
  getSavedEpisodeArtwork,
  hasEpisodeMarker,
  preloadMediaArtwork,
  toListedShow,
} from "~/features/links/media-artwork"
import type { ListedShow } from "~/features/links/media-artwork"
import { sortMediaNodes } from "~/features/links/sort-media-entries"
import { preloadTmdbImage } from "~/features/links/tmdb-image"
import type { TmdbImageType } from "~/features/links/tmdb-image"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"
import { prefersLessData } from "~/lib/prefers-less-data"
import { createIntentPreloadHandlers } from "~/lib/preload-intent"

import { openFirstTabs } from "./folder-tab-levels"
import { getFolderTabs } from "./folder-tabs-preference"
import {
  getLinksAtFolderPath,
  getSingleFolderDescendPath,
} from "./save-list-browser-model"
import {
  GALLERY_GROUP_ARTWORK_SIZES,
  MEDIA_LIST_EPISODE_STILL_SIZES,
} from "./save-list-layout-constants"

export const PRELOADED_ROW_COUNT = 8

const preloadStill = (path: string): void =>
  preloadTmdbImage(path, {
    sizes: MEDIA_LIST_EPISODE_STILL_SIZES,
    imageType: "still",
  })

export const preloadArtworkImage = async (
  request: MediaArtworkRequest | undefined,
  imageType: TmdbImageType
): Promise<void> => {
  const artwork = await preloadMediaArtwork(request)
  if (imageType === "still" && artwork?.stillPath) {
    preloadStill(artwork.stillPath)
  } else if (imageType === "poster" && artwork?.posterPath) {
    preloadTmdbImage(artwork.posterPath, {
      sizes: GALLERY_GROUP_ARTWORK_SIZES,
      imageType,
    })
  }
}

export const preloadEpisodeStill = (
  label: string,
  {
    parentFolderName,
    show,
  }: { readonly parentFolderName?: string; readonly show?: ListedShow }
): void => {
  const request = getMediaArtworkRequest(label, parentFolderName, { show })
  const saved = getSavedEpisodeArtwork(show, request)
  if (saved?.stillPath) {
    preloadStill(saved.stillPath)
    return
  }
  void preloadArtworkImage(request, "still")
}

export const preloadFolderArtwork = (
  item: LinkViewItem,
  links: ReadonlyArray<ExtractedLink>,
  folderLabels: ReadonlyArray<string>
): void => {
  const { isEpisodeListing, parentFolderName, seasonArtworkRequest } =
    getEpisodeListing(item, links, folderLabels)
  if (!isEpisodeListing || prefersLessData()) {
    return
  }
  const artwork = getKnownMediaArtwork(seasonArtworkRequest, item.artwork)
  if (seasonArtworkRequest && !artwork) {
    void preloadArtworkImage(seasonArtworkRequest, "poster")
  }
  const show = toListedShow(seasonArtworkRequest, artwork, item.artwork)
  const episodes = sortMediaNodes([...links])
    .filter(({ label }) => hasEpisodeMarker(label, parentFolderName))
    .slice(0, PRELOADED_ROW_COUNT)
  for (const { label } of episodes) {
    preloadEpisodeStill(label, { parentFolderName, show })
  }
}

const preloadLandingArtwork = (item: LinkViewItem): void => {
  const links = toLinkViewModel(item).extractedLinks
  const landingPath = getSingleFolderDescendPath(links)
  const folderPath = getFolderTabs()
    ? openFirstTabs(links, landingPath)
    : landingPath
  preloadFolderArtwork(
    item,
    getLinksAtFolderPath(links, folderPath),
    folderPath.map(({ label }) => label)
  )
}

export const createFolderPreload = (
  item: LinkViewItem,
  { preloadFolder }: LinkItemActions,
  hasPosters: boolean
) => {
  const preloadItem = async () => {
    if (prefersLessData()) {
      return
    }
    const readyItem = item.isMissingFiles ? await preloadFolder?.(item) : item
    if (readyItem && hasPosters) {
      preloadLandingArtwork(readyItem)
    }
  }
  return () => void preloadItem()
}
export const getFolderPreloadHandlers = (
  item: LinkViewItem,
  actions: LinkItemActions,
  hasPosters: boolean
) => createIntentPreloadHandlers(createFolderPreload(item, actions, hasPosters))
