import type { ExtractedLink, MetaData } from "~/features/links/types"

import { getFolderTitleFromContents } from "./media-artwork/gallery-grouping"

export { getFolderTitleFromContents }

export const UNTITLED_FOLDER_TITLE = "Folder"

export const getFilenameFromUrl = (url: string): string => {
  try {
    const parsedUrl = new URL(url)
    const disposition =
      parsedUrl.searchParams.get("response-content-disposition") ??
      parsedUrl.searchParams.get("content-disposition")
    if (disposition) {
      const match = disposition.match(
        /filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i
      )
      if (match?.[1]) {
        return decodeURIComponent(match[1].trim())
      }
    }
    const queryFilename =
      parsedUrl.searchParams.get("filename") ??
      parsedUrl.searchParams.get("file")
    if (queryFilename) {
      return decodeURIComponent(queryFilename.trim())
    }
    const lastPathPart = parsedUrl.pathname
      .split("/")
      .findLast((pathPart) => pathPart.length > 0)
    return lastPathPart && lastPathPart.length > 1
      ? decodeURIComponent(lastPathPart)
      : parsedUrl.hostname
  } catch {
    return url
  }
}

const getSourceTitle = (meta: MetaData): string | undefined =>
  meta.title || meta.pageTitle || meta.filename || undefined

// A URL that identifies its folder through the query string, such as a
// Bhadoo `/fallback?id=` link, names an endpoint rather than the folder.
const urlNamesFolder = (targetUrl: string): boolean => {
  try {
    const parsedUrl = new URL(targetUrl)
    return (
      parsedUrl.search === "" &&
      parsedUrl.pathname.split("/").some((pathPart) => pathPart.length > 0)
    )
  } catch {
    return true
  }
}

// A folder that neither its Source nor its URL names is titled from its
// extracted contents.
export const isUntitledFolder = (
  targetUrl: string,
  meta: MetaData,
  extractedLinks: readonly ExtractedLink[]
): boolean =>
  getSourceTitle(meta) === undefined &&
  extractedLinks.length > 0 &&
  !urlNamesFolder(targetUrl)

export const getLinkTitle = (
  targetUrl: string,
  meta: MetaData,
  extractedLinks: readonly ExtractedLink[] = []
): string => {
  const sourceTitle = getSourceTitle(meta)
  if (sourceTitle) {
    return sourceTitle
  }
  if (isUntitledFolder(targetUrl, meta, extractedLinks)) {
    return getFolderTitleFromContents(extractedLinks) ?? UNTITLED_FOLDER_TITLE
  }
  return getFilenameFromUrl(targetUrl)
}

const formatUntitledFolderTitle = (number: number): string =>
  number === 1 ? UNTITLED_FOLDER_TITLE : `${UNTITLED_FOLDER_TITLE} (${number})`

// Takes the lowest number not already used by one of the user's titles.
export const getAvailableUntitledFolderTitle = (
  takenTitles: ReadonlySet<string>
): string => {
  let number = 1
  while (takenTitles.has(formatUntitledFolderTitle(number))) {
    number += 1
  }
  return formatUntitledFolderTitle(number)
}
