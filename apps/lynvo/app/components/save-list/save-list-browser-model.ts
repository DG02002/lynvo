import {
  Folder02Icon,
  Folder03Icon,
  FolderSymlinkIcon,
} from "@hugeicons/core-free-icons"
import { getTvDisplayTitle } from "~shared/folder-media-identity"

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
  const view = toLinkViewModel(item)
  return view.sourceName || view.pluginName || item.url
}

export const getItemTitle = (item: LinkListItem | LinkViewItem) =>
  toLinkViewModel(item).title || new URL(item.url).hostname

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
  folderIds: Array<string>
): Array<FolderLevel> => {
  const resolvedPath: Array<FolderLevel> = []
  let links = rootLinks
  for (const folderId of folderIds) {
    const folder = links.find((link) => getMediaNodeKey(link) === folderId)
    if (!folder || !getMediaNodeInteractionState(folder).isFolder) {
      break
    }
    resolvedPath.push({ id: folderId, label: folder.label })
    links = folder.children ?? []
  }
  return resolvedPath
}
