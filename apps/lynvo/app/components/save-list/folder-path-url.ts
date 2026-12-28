import { SAVE_FOLDER_PATH_SEARCH_PARAM } from "~/lib/paths"

import type { FolderLevel } from "./save-list-browser-model"

export interface ParsedFolderPath {
  readonly hasSearchParam: boolean
  readonly codes: Array<string>
}

const FOLDER_CODE_LENGTH = 5
const HASH_START = 0x81_1c_9d_c5
const HASH_PRIME = 0x01_00_01_93

export const getFolderCode = (folderId: string): string => {
  let hash = HASH_START
  for (const character of folderId) {
    hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), HASH_PRIME)
  }
  return (hash >>> 0)
    .toString(36)
    .padStart(FOLDER_CODE_LENGTH, "0")
    .slice(-FOLDER_CODE_LENGTH)
}

export const getFolderCodes = (
  folderPath: ReadonlyArray<FolderLevel>
): Array<string> => folderPath.map(({ id }) => getFolderCode(id))

export const parseFolderPath = (search: string): ParsedFolderPath => {
  const value = new URLSearchParams(search).get(SAVE_FOLDER_PATH_SEARCH_PARAM)
  return {
    hasSearchParam: value !== null,
    codes: value ? value.split("/") : [],
  }
}

export const createFolderPathSearch = (
  currentSearch: string,
  folderPath: ReadonlyArray<FolderLevel>
): string => {
  const searchParams = new URLSearchParams(currentSearch)
  searchParams.delete(SAVE_FOLDER_PATH_SEARCH_PARAM)
  const otherSearch = searchParams.toString()
  const pathSearch =
    folderPath.length > 0
      ? `${SAVE_FOLDER_PATH_SEARCH_PARAM}=${getFolderCodes(folderPath).join("/")}`
      : ""
  const search = [otherSearch, pathSearch].filter(Boolean).join("&")
  return search ? `?${search}` : ""
}
