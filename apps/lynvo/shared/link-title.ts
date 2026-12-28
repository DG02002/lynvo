import { getFolderTitleFromContents } from "./folder-media-identity"
import type { DescendantMediaNode } from "./folder-media-identity"

interface LinkTitleMetadata {
  readonly title?: string
  readonly pageTitle?: string
  readonly filename?: string
}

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

const getSourceTitle = (meta: LinkTitleMetadata): string | undefined =>
  meta.title || meta.pageTitle || meta.filename || undefined

export const hasTemporaryTitle = (
  targetUrl: string,
  title: string | null | undefined
): boolean => !title || title === getFilenameFromUrl(targetUrl)

const GENERIC_FOLDER_ENDPOINT_PATTERN = /^(?:\d+:)?fallback$/i

const urlNamesFolder = (targetUrl: string): boolean => {
  try {
    const parsedUrl = new URL(targetUrl)
    const lastPathPart = parsedUrl.pathname
      .split("/")
      .findLast((pathPart) => pathPart.length > 0)
    if (!lastPathPart) {
      return false
    }
    if (
      parsedUrl.searchParams.has("id") ||
      (parsedUrl.search !== "" &&
        GENERIC_FOLDER_ENDPOINT_PATTERN.test(lastPathPart))
    ) {
      return false
    }
    return true
  } catch {
    return true
  }
}

export const isUntitledFolder = (
  targetUrl: string,
  meta: LinkTitleMetadata,
  extractedLinks: ReadonlyArray<DescendantMediaNode>
): boolean =>
  getSourceTitle(meta) === undefined &&
  extractedLinks.length > 0 &&
  !urlNamesFolder(targetUrl)

export const getLinkTitle = (
  targetUrl: string,
  meta: LinkTitleMetadata,
  extractedLinks: ReadonlyArray<DescendantMediaNode> = []
): string => {
  const sourceTitle = hasTemporaryTitle(targetUrl, meta.title)
    ? meta.pageTitle || meta.filename || meta.title
    : meta.title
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

export const getAvailableUntitledFolderTitle = (
  takenTitles: ReadonlySet<string>
): string => {
  let number = 1
  while (takenTitles.has(formatUntitledFolderTitle(number))) {
    number += 1
  }
  return formatUntitledFolderTitle(number)
}
