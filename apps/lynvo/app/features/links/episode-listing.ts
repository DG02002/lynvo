import type { MediaArtworkRequest } from "@lynvo/lynvo-plugin-server/artwork-contracts"

import { getSharedSeasonIdentity } from "./link-card"
import { getLinkViewItemMetadata } from "./link-metadata-accessors"
import { toLinkViewModel } from "./link-view-models"
import {
  getEpisodeKey,
  getEpisodeListingLabels,
  getListingContextName,
  getMediaArtworkRequest,
  hasEpisodeMarker,
  isEpisodeOnlyListing,
  pickSavedArtwork,
  toListedShow,
} from "./media-artwork/media-artwork-identity"
import type { ExtractedLink, LinkViewItem } from "./types"

const MAX_SAVED_EPISODES = 200

export const getItemTitle = (item: LinkViewItem): string =>
  toLinkViewModel(item).title || new URL(item.url).hostname

export const getStoredArtworkRequest = (
  item: LinkViewItem
): MediaArtworkRequest | undefined => {
  const { artwork } = getLinkViewItemMetadata(item)
  return (
    artwork && {
      mediaKind: artwork.mediaKind ?? "tv",
      title: artwork.title,
      providerId: artwork.providerId,
      year: artwork.year,
    }
  )
}

const getSeasonArtworkRequest = (
  item: LinkViewItem,
  season: SharedSeasonIdentity | undefined
): MediaArtworkRequest | undefined =>
  season &&
  (getStoredArtworkRequest(item) ?? {
    mediaKind: "tv",
    title: season.requestTitle,
    year: season.year,
    seasonNumber: season.seasonNumber,
  })

export const getEpisodeListing = (
  item: LinkViewItem,
  links: ReadonlyArray<ExtractedLink>,
  folderLabels: ReadonlyArray<string>
) => {
  const parentFolderName = getListingContextName(
    getItemTitle(item),
    folderLabels,
    links.map(({ label }) => label)
  )
  const labels = getEpisodeListingLabels(links, parentFolderName)
  const isEpisodeListing =
    labels.length > 0 && isEpisodeOnlyListing(labels, parentFolderName)
  const sharedSeasonIdentity = isEpisodeListing
    ? getSharedSeasonIdentity(labels, parentFolderName, getItemTitle(item))
    : undefined
  return {
    parentFolderName,
    isEpisodeListing,
    sharedSeasonIdentity,
    seasonArtworkRequest: getSeasonArtworkRequest(item, sharedSeasonIdentity),
  }
}

const listEpisodeRequests = (
  item: LinkViewItem,
  links: ReadonlyArray<ExtractedLink>,
  folderLabels: ReadonlyArray<string>
): ReadonlyArray<MediaArtworkRequest> => {
  const { isEpisodeListing, parentFolderName, seasonArtworkRequest } =
    getEpisodeListing(item, links, folderLabels)
  const show = toListedShow(
    seasonArtworkRequest,
    pickSavedArtwork(seasonArtworkRequest, item.artwork),
    item.artwork
  )
  const isSavedShow = isEpisodeListing && show?.savedArtwork !== undefined
  return links.flatMap(({ label, children }) => {
    const request =
      isSavedShow && hasEpisodeMarker(label, parentFolderName)
        ? getMediaArtworkRequest(label, parentFolderName, { show })
        : undefined
    return [
      ...(request ? [request] : []),
      ...(children
        ? listEpisodeRequests(item, children, [...folderLabels, label])
        : []),
    ]
  })
}

export const getMissingEpisodes = (
  item: LinkViewItem
): ReadonlyMap<string, MediaArtworkRequest> => {
  const saved = item.artwork?.episodes ?? {}
  const episodes = new Map(
    listEpisodeRequests(item, toLinkViewModel(item).extractedLinks, []).map(
      (request) => [getEpisodeKey(request), request]
    )
  )
  return new Map(
    [...episodes].slice(0, MAX_SAVED_EPISODES).filter(([key]) => !saved[key])
  )
}
