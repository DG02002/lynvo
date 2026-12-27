import { SAVE_FOLDER_PATH_SEARCH_PARAM } from "~/lib/paths"

import type { FolderLevel } from "./save-list-browser-model"

export interface ParsedFolderPath {
  hasSearchParam: boolean
  ids: Array<string>
}

const readFolderPathValue = (search: string): string | null =>
  new URLSearchParams(search).get(SAVE_FOLDER_PATH_SEARCH_PARAM)

const decodeFolderId = (segment: string): string => {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

const escapeFolderId = (id: string): string =>
  id.replaceAll("%", "%25").replaceAll("/", "%2F")

export const parseFolderPath = (search: string): ParsedFolderPath => {
  const folderPathValue = readFolderPathValue(search)
  if (folderPathValue === null) {
    return { hasSearchParam: false, ids: [] }
  }
  if (folderPathValue === "") {
    return { hasSearchParam: true, ids: [] }
  }

  const ids: Array<string> = []
  for (const segment of folderPathValue.split("/")) {
    if (!segment) {
      return { hasSearchParam: true, ids: [] }
    }
    ids.push(decodeFolderId(segment))
  }
  return { hasSearchParam: true, ids }
}

const encodeFolderPath = (folderPath: Array<FolderLevel>): string =>
  folderPath
    .map((folder) => encodeURIComponent(escapeFolderId(folder.id)))
    .join("/")

export const createFolderPathSearch = (
  currentSearch: string,
  folderPath: Array<FolderLevel>
): string => {
  const searchParams = new URLSearchParams(currentSearch)
  searchParams.delete(SAVE_FOLDER_PATH_SEARCH_PARAM)
  const otherSearch = searchParams.toString()
  if (folderPath.length === 0) {
    return otherSearch ? `?${otherSearch}` : ""
  }

  const encodedPath = encodeFolderPath(folderPath)
  const prefix = otherSearch ? `${otherSearch}&` : ""
  return `?${prefix}${SAVE_FOLDER_PATH_SEARCH_PARAM}=${encodedPath}`
}
