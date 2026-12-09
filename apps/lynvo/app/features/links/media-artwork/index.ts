// Keep the media classification and season identity globals available to
// feature modules that still use those internal UI-only types.
import "./media-artwork-types"

export type { GalleryGroup } from "./media-artwork-types"
export { getFolderCollectionMembers } from "~shared/folder-media-identity"
export {
  getGalleryGroups,
  getGalleryItemLabel,
  getSharedSeasonIdentity,
} from "./gallery-grouping"
export {
  getCollectionArtworkRequest,
  getEpisodeListingLabels,
  getMediaArtworkRequest,
  getMediaDisplayTitle,
  getMediaEpisodeDisplayTitle,
  getShowFolderArtworkRequest,
  hasEpisodeMarker,
  isEpisodeOnlyListing,
  isShowSeasonListing,
} from "./media-artwork-identity"
export { isNonMediaFilename } from "~shared/media-filename-parser"
export { fetchMediaArtwork } from "./media-artwork-client"
export { useMediaArtwork, useMediaArtworkLookup } from "./use-media-artwork"
