import type { SavedArtwork } from "~shared/api-contracts"

import type { LinkItemActions } from "~/features/links/link-item-actions"
import {
  getGalleryItemLabel,
  getMediaArtworkRequest,
  preloadMediaArtwork,
} from "~/features/links/media-artwork"
import type { GalleryGroup } from "~/features/links/media-artwork"
import { preloadTmdbImage } from "~/features/links/tmdb-image"
import type { TmdbImageType } from "~/features/links/tmdb-image"
import { prefersLessData } from "~/lib/prefers-less-data"

import { getFolderPreloadHandlers } from "./folder-preload"
import { getItemArtworkSource } from "./gallery-item-artwork"
import {
  GALLERY_GROUP_ARTWORK_SIZES,
  MEDIA_LIST_EPISODE_STILL_SIZES,
} from "./save-list-layout-constants"

const PRELOADED_ROW_COUNT = 8

interface GroupPreloadOptions {
  readonly actions: LinkItemActions
  readonly imagePath: string | undefined
  readonly imageType: TmdbImageType
}

export const getGroupSavedArtwork = ({
  items,
}: GalleryGroup): SavedArtwork | undefined =>
  items.find((item) => item.artwork?.posterPath)?.artwork

const preloadRowArtwork = async (
  label: string,
  showYear: number | undefined
): Promise<void> => {
  const source = getItemArtworkSource(label)
  if (!source) {
    return
  }
  const isEpisode = source.kind === "episode"
  const artwork = await preloadMediaArtwork(
    isEpisode
      ? getMediaArtworkRequest(label, undefined, { showYear })
      : source.request
  )
  const path = isEpisode ? artwork?.stillPath : artwork?.posterPath
  if (path) {
    preloadTmdbImage(path, {
      sizes: MEDIA_LIST_EPISODE_STILL_SIZES,
      imageType: isEpisode ? "still" : "poster",
    })
  }
}

export const getGroupPreloadHandlers = (
  group: GalleryGroup,
  { actions, imagePath, imageType }: GroupPreloadOptions
) => {
  const [item] = group.items
  const folderHandlers =
    group.items.length === 1
      ? getFolderPreloadHandlers(item, actions)
      : undefined
  const preload = () => {
    folderHandlers?.onFocus()
    if (prefersLessData()) {
      return
    }
    if (imagePath) {
      preloadTmdbImage(imagePath, {
        sizes: GALLERY_GROUP_ARTWORK_SIZES,
        imageType,
      })
    }
    if (group.artworkRequest?.mediaKind === "tv") {
      for (const member of group.items.slice(0, PRELOADED_ROW_COUNT)) {
        void preloadRowArtwork(
          getGalleryItemLabel(member),
          group.artworkRequest.year
        )
      }
    }
  }
  return { onPointerEnter: preload, onFocus: preload }
}
