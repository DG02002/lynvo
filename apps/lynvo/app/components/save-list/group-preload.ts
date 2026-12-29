import type { SavedArtwork } from "~shared/api-contracts"

import type { LinkItemActions } from "~/features/links/link-item-actions"
import {
  getGalleryItemLabel,
  getKnownMediaArtwork,
  toListedShow,
} from "~/features/links/media-artwork"
import type { GalleryGroup } from "~/features/links/media-artwork"
import { preloadTmdbImage } from "~/features/links/tmdb-image"
import type { TmdbImageType } from "~/features/links/tmdb-image"
import { prefersLessData } from "~/lib/prefers-less-data"
import { schedulePreload } from "~/lib/preload-intent"

import {
  getFolderPreloadHandlers,
  preloadArtworkImage,
  preloadEpisodeStill,
  PRELOADED_ROW_COUNT,
} from "./folder-preload"
import { getItemArtworkSource } from "./gallery-item-artwork"
import { GALLERY_GROUP_ARTWORK_SIZES } from "./save-list-layout-constants"

interface GroupPreloadOptions {
  readonly actions: LinkItemActions
  readonly imagePath: string | undefined
  readonly imageType: TmdbImageType
}

export const getGroupSavedArtwork = ({
  items,
}: GalleryGroup): SavedArtwork | undefined =>
  items.find((item) => item.artwork?.posterPath)?.artwork

const preloadGroupRows = (group: GalleryGroup): void => {
  const { artworkRequest } = group
  if (artworkRequest?.mediaKind !== "tv") {
    return
  }
  const artwork = getKnownMediaArtwork(
    artworkRequest,
    getGroupSavedArtwork(group)
  )
  for (const member of group.items.slice(0, PRELOADED_ROW_COUNT)) {
    const label = getGalleryItemLabel(member)
    const source = getItemArtworkSource(label)
    if (source?.kind === "season") {
      void preloadArtworkImage(source.request, "poster")
    } else if (source) {
      preloadEpisodeStill(label, {
        show: toListedShow(artworkRequest, artwork, member.artwork),
      })
    }
  }
}

export const getGroupPreloadHandlers = (
  group: GalleryGroup,
  { actions, imagePath, imageType }: GroupPreloadOptions
) => {
  const [item] = group.items
  const folderHandlers =
    item && group.items.length === 1
      ? getFolderPreloadHandlers(item, actions, true)
      : undefined
  const preload = () => {
    folderHandlers?.preload()
    if (prefersLessData()) {
      return
    }
    if (imagePath) {
      preloadTmdbImage(imagePath, {
        sizes: GALLERY_GROUP_ARTWORK_SIZES,
        imageType,
      })
    }
    preloadGroupRows(group)
  }
  return {
    onPointerEnter: () => schedulePreload(preload),
    onFocus: () => schedulePreload(preload),
    preload,
  }
}
