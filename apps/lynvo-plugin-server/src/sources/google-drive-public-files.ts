import {
  collectHtml,
  decodeHtmlEntities,
  ProtocolError,
} from "@dg02002/lynvo-plugin-server-protocol"
import type {
  MediaNode,
  ExtractSuccessResponse,
  RangeRequestCapability,
} from "@dg02002/lynvo-plugin-server-protocol"

import {
  GOOGLE_DRIVE_FOLDER_MIME_TYPE,
  GOOGLE_DRIVE_PUBLIC_FOLDER_MAX_HTML_BYTES,
  GOOGLE_DRIVE_PUBLIC_FOLDER_MAX_ITEMS,
} from "../constants"
import {
  createPluginResponseMetadata,
  getSourceRequestContext,
} from "../plugin-adapter"
import type {
  PluginAdapterOptions,
  SourceRequestContext,
} from "../plugin-adapter"
import {
  cancelUpstreamResponseBody,
  readBoundedUpstreamText,
} from "../upstream-response"
import { decodeUrlComponent, encodeUrlPathSegment } from "../url-policy"
import { fetchWithSourceRetries } from "./fetch-with-retries"
import { formatFileSize } from "./file-size"
import {
  getResponseFileSize,
  parseContentDispositionFilename,
} from "./media-metadata"
import {
  createSourceFolderNodes,
  createSourcePlayableNode,
  readRangeRequestCapability,
} from "./media-node"
import type { SourceFolderNodeInput } from "./media-node"
import { isVideoFile } from "./video-file"

const GOOGLE_DRIVE_FILE_PATH_PATTERN = /^\/file\/d\/([^/]+)(?:\/|$)/
const GOOGLE_DRIVE_FOLDER_PATH_PATTERN = /^\/drive\/folders\/([^/]+)(?:\/|$)/
const readPayload = (html: string) => {
  const marker = "window['_DRIVE_ivd']"
  const first = html.indexOf(marker)
  const position = first < 0 ? html.indexOf('window["_DRIVE_ivd"]') : first
  if (position < 0) {
    return undefined
  }
  const assignment = /\s*=\s*(["'])/uy
  assignment.lastIndex = position + marker.length
  const match = assignment.exec(html)
  if (!match) {
    return undefined
  }
  const start = assignment.lastIndex
  for (let index = start; index < html.length; index += 1) {
    if (html[index] === "\\") {
      index += 1
    } else if (html[index] === match[1]) {
      return html.slice(start, index)
    }
  }
  return undefined
}

export const extractGoogleDriveFileId = (value: string | URL): string => {
  const url = typeof value === "string" ? new URL(value) : value
  if (url.protocol !== "https:" || url.hostname !== "drive.google.com") {
    throw new ProtocolError(
      "UNSUPPORTED_URL",
      "Only drive.google.com file URLs are supported."
    )
  }
  const match = GOOGLE_DRIVE_FILE_PATH_PATTERN.exec(url.pathname)
  const fileId = match?.[1]
  if (!fileId) {
    throw new ProtocolError(
      "UNSUPPORTED_URL",
      "The Google Drive URL does not contain a file id."
    )
  }
  return decodeUrlComponent(fileId)
}

export const createGoogleDriveDownloadUrl = (
  fileId: string,
  resourceKey?: string
): string => {
  const downloadUrl = new URL("https://drive.usercontent.google.com/download")
  downloadUrl.searchParams.set("id", fileId)
  downloadUrl.searchParams.set("export", "download")
  downloadUrl.searchParams.set("confirm", "t")
  if (resourceKey) {
    downloadUrl.searchParams.set("resourcekey", resourceKey)
  }
  return downloadUrl.toString()
}

export const extractGoogleDriveFolderId = (value: string | URL): string => {
  const url = typeof value === "string" ? new URL(value) : value
  if (url.protocol !== "https:" || url.hostname !== "drive.google.com") {
    throw new ProtocolError(
      "UNSUPPORTED_URL",
      "Only drive.google.com folder URLs are supported."
    )
  }
  const folderId = GOOGLE_DRIVE_FOLDER_PATH_PATTERN.exec(url.pathname)?.[1]
  if (!folderId) {
    throw new ProtocolError(
      "UNSUPPORTED_URL",
      "The Google Drive URL does not contain a folder id."
    )
  }
  return decodeUrlComponent(folderId)
}

export interface GoogleDrivePublicFileMetadata {
  filename: string
  size?: string
  rangeRequest: RangeRequestCapability
}

const isHtmlResponse = (response: Response): boolean =>
  response.headers.get("content-type")?.toLowerCase().includes("text/html") ??
  false

export const fetchGoogleDrivePublicFileMetadata = async (
  downloadUrl: string,
  sourceRequestContext: Partial<SourceRequestContext> = {}
): Promise<GoogleDrivePublicFileMetadata> => {
  const response = await fetchWithSourceRetries(
    downloadUrl,
    { headers: { Range: "bytes=0-0" } },
    sourceRequestContext
  )
  if (isHtmlResponse(response)) {
    await cancelUpstreamResponseBody(response)
    throw new Error("Google Drive file is rate-limited. Try again in 24 hours.")
  }
  if (!response.ok) {
    await cancelUpstreamResponseBody(response)
    throw new Error("Google Drive file is not publicly accessible.")
  }
  try {
    const filename =
      parseContentDispositionFilename(
        response.headers.get("content-disposition")
      ) ?? "Google Drive file"
    const size = getResponseFileSize(response)
    // The probe above already asked for one byte, so its response decides the
    // range capability instead of a second request at handoff time.
    const rangeRequest: RangeRequestCapability =
      readRangeRequestCapability(response)
    return { filename, size, rangeRequest }
  } finally {
    await cancelUpstreamResponseBody(response)
  }
}

export interface GoogleDrivePublicFolderItem {
  id: string
  name: string
  mimeType: string
  size?: number
}

const decoder = new TextDecoder()
const hex = (byte: number) => {
  if (byte >= 48 && byte <= 57) {
    return byte - 48
  }
  const lower = byte | 32
  return lower >= 97 && lower <= 102 ? lower - 87 : -1
}
const decodeGoogleDriveFolderPayload = (payload: string) => {
  const bytes = new TextEncoder().encode(payload)
  let written = 0
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] === 92 && bytes[i + 1] === 39) {
      i += 1
    } else if (
      bytes[i] === 92 &&
      (bytes[i + 1] | 32) === 120 &&
      i + 3 < bytes.length
    ) {
      const high = hex(bytes[i + 2])
      const low = hex(bytes[i + 3])
      if (high >= 0 && low >= 0) {
        bytes[written++] = (high << 4) | low
        i += 3
        continue
      }
    }
    bytes[written++] = bytes[i]
  }
  return decoder.decode(bytes.subarray(0, written))
}
export const parseGoogleDrivePublicFolderItems = (
  html: string
): Array<GoogleDrivePublicFolderItem> => {
  const encodedPayload = readPayload(html)
  if (!encodedPayload) {
    throw new Error("Google Drive folder is not publicly accessible.")
  }
  const payload: unknown = JSON.parse(
    decodeGoogleDriveFolderPayload(encodedPayload)
  )
  if (!Array.isArray(payload) || !Array.isArray(payload[0])) {
    throw new Error("Google Drive returned a malformed public folder.")
  }
  const items: Array<unknown> = payload[0]
  if (items.length > GOOGLE_DRIVE_PUBLIC_FOLDER_MAX_ITEMS) {
    throw new Error("Google Drive public folder contains too many items.")
  }
  return items.map((item) => {
    if (
      !Array.isArray(item) ||
      typeof item[0] !== "string" ||
      typeof item[2] !== "string" ||
      typeof item[3] !== "string"
    ) {
      throw new Error("Google Drive returned a malformed public folder.")
    }
    const result: GoogleDrivePublicFolderItem = {
      id: item[0],
      name: item[2],
      mimeType: item[3],
    }
    const size: unknown = item.at(13)
    if (typeof size === "number") {
      result.size = size
    }
    return result
  })
}

export const createGoogleDrivePublicFolderNodes = (
  items: ReadonlyArray<GoogleDrivePublicFolderItem>
): Array<MediaNode> =>
  createSourceFolderNodes(
    items.flatMap<SourceFolderNodeInput>((item) => {
      if (item.mimeType === GOOGLE_DRIVE_FOLDER_MIME_TYPE) {
        return [
          {
            kind: "folder",
            id: item.id,
            label: item.name,
            nodeUrl: `https://drive.google.com/drive/folders/${encodeUrlPathSegment(item.id)}`,
          },
        ]
      }
      if (!isVideoFile(item.name)) {
        return []
      }
      return [
        {
          kind: "file",
          id: item.id,
          label: item.name,
          mediaUrl: createGoogleDriveDownloadUrl(item.id),
          size: formatFileSize(item.size),
        },
      ]
    })
  )

export const extractGoogleDrivePublicFolder = async ({
  targetUrl,
  plugin,
  publicAssetOrigin,
  sourceRequestContext: providedSourceRequestContext,
}: PluginAdapterOptions): Promise<ExtractSuccessResponse> => {
  const sourceRequestContext = getSourceRequestContext(
    plugin,
    providedSourceRequestContext
  )
  extractGoogleDriveFolderId(targetUrl)
  const response = await fetchWithSourceRetries(
    targetUrl,
    {},
    sourceRequestContext
  )
  if (!response.ok) {
    await cancelUpstreamResponseBody(response)
    throw new Error("Google Drive folder is not publicly accessible.")
  }
  const declaredSize = Number(response.headers.get("content-length"))
  if (
    Number.isFinite(declaredSize) &&
    declaredSize > GOOGLE_DRIVE_PUBLIC_FOLDER_MAX_HTML_BYTES
  ) {
    await cancelUpstreamResponseBody(response)
    throw new Error("Google Drive public folder response is too large.")
  }
  const html = await readBoundedUpstreamText(response).catch(
    (error: unknown) => {
      if (
        error instanceof Error &&
        error.message === "Upstream response exceeded its byte limit."
      ) {
        throw new Error("Google Drive public folder response is too large.")
      }
      throw error
    }
  )
  const fragments: Array<string> = []
  await collectHtml(html, {
    title: {
      text(chunk) {
        fragments.push(chunk.text)
      },
    },
  })
  const title =
    decodeHtmlEntities(fragments.join("")).replace(
      /\s+[–-]\s+Google Drive$/u,
      ""
    ) || "Google Drive folder"
  return {
    plugin: createPluginResponseMetadata(plugin, publicAssetOrigin, title),
    nodes: createGoogleDrivePublicFolderNodes(
      parseGoogleDrivePublicFolderItems(html)
    ),
    extensions: {},
  }
}

export const extractGoogleDrivePublicFile = async ({
  targetUrl,
  plugin,
  publicAssetOrigin,
  sourceRequestContext: providedSourceRequestContext,
}: PluginAdapterOptions): Promise<ExtractSuccessResponse> => {
  const sourceRequestContext = getSourceRequestContext(
    plugin,
    providedSourceRequestContext
  )
  const sourceUrl = new URL(targetUrl)
  const fileId = extractGoogleDriveFileId(sourceUrl)
  const resourceKey = sourceUrl.searchParams.get("resourcekey") ?? undefined
  const downloadUrl = createGoogleDriveDownloadUrl(fileId, resourceKey)
  const metadata = await fetchGoogleDrivePublicFileMetadata(
    downloadUrl,
    sourceRequestContext
  )
  const node = createSourcePlayableNode({
    id: fileId,
    label: metadata.filename,
    url: downloadUrl,
    size: metadata.size,
    rangeRequest: metadata.rangeRequest,
  })
  return {
    plugin: createPluginResponseMetadata(
      plugin,
      publicAssetOrigin,
      metadata.filename
    ),
    nodes: [node],
    extensions: {},
  }
}

export const extractGoogleDrivePublicLink = (
  options: PluginAdapterOptions
): Promise<ExtractSuccessResponse> =>
  GOOGLE_DRIVE_FOLDER_PATH_PATTERN.test(new URL(options.targetUrl).pathname)
    ? extractGoogleDrivePublicFolder(options)
    : extractGoogleDrivePublicFile(options)
