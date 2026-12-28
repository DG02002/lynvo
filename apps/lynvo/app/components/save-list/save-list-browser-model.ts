import {
  Folder02Icon,
  Folder03Icon,
  FolderSymlinkIcon,
} from "@hugeicons/core-free-icons"
import { getTvDisplayTitle } from "~shared/folder-media-identity"

import { getItemTitle } from "~/features/links/episode-listing"
import { isDirectMediaItem } from "~/features/links/link-metadata-accessors"
import { toLinkViewModel } from "~/features/links/link-view-models"
import {
  getMediaNodeInteractionState,
  getMediaNodeKey,
} from "~/features/links/media-node-interaction"
import type {
  ExtractedLink,
  LinkListItem,
  LinkViewItem,
} from "~/features/links/types"

import { getFolderCode } from "./folder-path-url"

export interface FolderLevel {
  id: string
  label: string
}

const isLazyFolder = (link: ExtractedLink) =>
  getMediaNodeInteractionState(link).needsResolution

export const getFolderVisualState = (link: ExtractedLink, isOpen: boolean) => {
  if (isOpen) {
    return "open"
  }
  return isLazyFolder(link) ? "lazy-closed" : "closed"
}

export const getFolderIcon = (link: ExtractedLink, isOpen: boolean) => {
  const visualState = getFolderVisualState(link, isOpen)
  if (visualState === "open") {
    return Folder03Icon
  }
  return visualState === "lazy-closed" ? FolderSymlinkIcon : Folder02Icon
}

export const getResolvableSourceName = (
  link: ExtractedLink,
  item: LinkViewItem
) => {
  if (link.sourceName) {
    return link.sourceName
  }
  return getRowSourceName(item, false)
}

export const findRepeatedNames = (
  names: ReadonlyArray<string>
): ReadonlySet<string> =>
  new Set(names.filter((name, index) => names.indexOf(name) !== index))

export const getRowSourceName = (
  item: LinkListItem | LinkViewItem,
  isNameRepeated: boolean
): string => {
  if (isNameRepeated && isDirectMediaItem(item)) {
    return new URL(item.url).hostname.replace(/^www\./, "")
  }
  const view = toLinkViewModel(item)
  return view.sourceName || view.pluginName || item.url
}

export const getItemShowTitle = (item: LinkListItem): string => {
  const identity = item.card?.identity
  return identity?.mediaKind === "tv"
    ? getTvDisplayTitle(
        item.artwork?.title ?? identity.requestTitle,
        identity.seasonNumber
      )
    : getItemTitle(item)
}

export const getLinksAtFolderPath = (
  rootLinks: Array<ExtractedLink>,
  folderPath: Array<FolderLevel>
) =>
  folderPath.reduce<Array<ExtractedLink>>((currentLinks, folder) => {
    const currentFolder = currentLinks.find(
      (link) => getMediaNodeKey(link) === folder.id
    )
    return currentFolder?.children ?? []
  }, rootLinks)

export const resolveFolderPath = (
  rootLinks: Array<ExtractedLink>,
  folderCodes: ReadonlyArray<string>
): Array<FolderLevel> => {
  const resolvedPath: Array<FolderLevel> = []
  let links = rootLinks
  for (const code of folderCodes) {
    const folder = links.find(
      (link) => getFolderCode(getMediaNodeKey(link)) === code
    )
    if (!folder || !getMediaNodeInteractionState(folder).isFolder) {
      break
    }
    resolvedPath.push({ id: getMediaNodeKey(folder), label: folder.label })
    links = folder.children ?? []
  }
  return resolvedPath
}

export const getSingleFolderDescendPath = (
  links: Array<ExtractedLink>
): Array<FolderLevel> => {
  const descendedPath: Array<FolderLevel> = []
  let currentLinks = links
  while (currentLinks.length === 1) {
    const [onlyLink] = currentLinks
    if (onlyLink === undefined) {
      break
    }
    if (!getMediaNodeInteractionState(onlyLink).canExpand) {
      break
    }
    descendedPath.push({ id: getMediaNodeKey(onlyLink), label: onlyLink.label })
    currentLinks = onlyLink.children ?? []
  }
  return descendedPath
}
