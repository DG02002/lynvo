import {
  getMediaNodeInteractionState,
  getMediaNodeKey,
  isMirrorResolvableMediaNode,
} from "~/features/links/media-node-interaction"
import { sortMediaNodes } from "~/features/links/sort-media-entries"
import type { ExtractedLink } from "~/features/links/types"

import { getLinksAtFolderPath } from "./save-list-browser-model"
import type { FolderLevel } from "./save-list-browser-model"

export interface FolderTabLevel {
  readonly parentPath: Array<FolderLevel>
  readonly folders: ReadonlyArray<ExtractedLink>
  readonly selectedKey: string
}

const isTabFolder = (link: ExtractedLink): boolean =>
  getMediaNodeInteractionState(link).isFolder &&
  !link.copyOnly &&
  !isMirrorResolvableMediaNode(link)

const getTabFolders = (
  rootLinks: Array<ExtractedLink>,
  folderPath: Array<FolderLevel>
): ReadonlyArray<ExtractedLink> => {
  const links = getLinksAtFolderPath(rootLinks, folderPath)
  return links.every(isTabFolder) ? sortMediaNodes(links) : []
}

export const isTabLevel = (
  rootLinks: Array<ExtractedLink>,
  folderPath: Array<FolderLevel>
): boolean => getTabFolders(rootLinks, folderPath).length > 0

export const hasFolderChoice = (
  rootLinks: Array<ExtractedLink>,
  folderPath: Array<FolderLevel>
): boolean =>
  [...folderPath, undefined].some(
    (_, depth) =>
      getTabFolders(rootLinks, folderPath.slice(0, depth)).length > 1
  )

export const openFirstTabs = (
  rootLinks: Array<ExtractedLink>,
  folderPath: Array<FolderLevel>
): Array<FolderLevel> => {
  const path = [...folderPath]
  for (;;) {
    const folder = getTabFolders(rootLinks, path).find(
      (link) => getMediaNodeInteractionState(link).canExpand
    )
    if (!folder) {
      return path.length === folderPath.length ? folderPath : path
    }
    path.push({ id: getMediaNodeKey(folder), label: folder.label })
  }
}

export const getFolderTabLevels = (
  rootLinks: Array<ExtractedLink>,
  folderPath: Array<FolderLevel>
): Array<FolderTabLevel> => {
  const levels: Array<FolderTabLevel> = []
  for (const [depth, { id }] of folderPath.entries()) {
    const parentPath = folderPath.slice(0, depth)
    const folders = getTabFolders(rootLinks, parentPath)
    if (folders.length > 1 || (folders.length === 1 && levels.length > 0)) {
      levels.push({ parentPath, folders, selectedKey: id })
    }
  }
  return levels
}
