import { SAVE_FOLDER_PATH_SEARCH_PARAM } from "~/lib/paths"

import type { FolderLevel } from "./save-list-browser-model"

export interface ParsedFolderPath {
  hasSearchParam: boolean
  ids: Array<string>
}

// React Router re-serializes the query before server rendering, so a raw "/"
// reaches the server as "%2F" while the browser keeps "/". Decoding through
// URLSearchParams gives both sides the same folder path; splitting the raw
// query string would make the server resolve a different folder.
const readFolderPathValue = (search: string): string | null =>
  new URLSearchParams(search).get(SAVE_FOLDER_PATH_SEARCH_PARAM)

// Links saved before this format may carry a literal "%" in an id; keep the
// segment as written rather than dropping the whole folder path.
const decodeFolderId = (segment: string): string => {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

// Escaping "%" keeps decodeURIComponent exact, and escaping "/" keeps an id
// from being read as a separator, so an opaque identifier may contain a slash.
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

// The value is URI-encoded once so that URLSearchParams decodes it back to the
// escaped path; the "/" separators stay readable in the URL.
export const encodeFolderPath = (folderPath: Array<FolderLevel>): string =>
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
