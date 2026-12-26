import { ProtocolError } from "@dg02002/lynvo-plugin-server-protocol"
import type {
  MediaNode,
  ExtractSuccessResponse,
  RangeRequestCapability,
} from "@dg02002/lynvo-plugin-server-protocol"
import { load } from "cheerio"
import { Result, Schema } from "effect"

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
const GOOGLE_DRIVE_FOLDER_PAYLOAD_PATTERN =
  /window\['_DRIVE_ivd'\]\s*=\s*'((?:\\.|[^'\\])*)'/

const googleDrivePublicFolderItemSchema = Schema.TupleWithRest(
  Schema.Tuple([Schema.String, Schema.Unknown, Schema.String, Schema.String]),
  [Schema.Unknown]
)
const googleDrivePublicFolderPayloadSchema = Schema.TupleWithRest(
  Schema.Tuple([Schema.Array(googleDrivePublicFolderItemSchema)]),
  [Schema.Unknown]
)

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

const decodeGoogleDriveFolderPayload = (payload: string): string => {
  const bytes: Array<number> = []
  let decoded = ""
  let index = 0
  const decoder = new TextDecoder()

  const flushBytes = (): void => {
    if (bytes.length === 0) {
      return
    }
    decoded += decoder.decode(Uint8Array.from(bytes))
    bytes.length = 0
  }

  while (index < payload.length) {
    const hexadecimalByte =
      payload[index] === "\\" &&
      (payload[index + 1] === "x" || payload[index + 1] === "X")
        ? payload.slice(index + 2, index + 4)
        : ""
    if (/^[0-9a-f]{2}$/i.test(hexadecimalByte)) {
      bytes.push(Number.parseInt(hexadecimalByte, 16))
      index += 4
      continue
    }

    flushBytes()
    if (payload.startsWith(String.raw`\'`, index)) {
      decoded += "'"
      index += 2
    } else {
      decoded += payload[index]
      index += 1
    }
  }
  flushBytes()
  return decoded
}

export const parseGoogleDrivePublicFolderItems = (
  html: string
): Array<GoogleDrivePublicFolderItem> => {
  const encodedPayload = GOOGLE_DRIVE_FOLDER_PAYLOAD_PATTERN.exec(html)?.[1]
  if (!encodedPayload) {
    throw new Error("Google Drive folder is not publicly accessible.")
  }
  const parsedPayload = Schema.decodeUnknownResult(
    googleDrivePublicFolderPayloadSchema
  )(JSON.parse(decodeGoogleDriveFolderPayload(encodedPayload)))
  if (Result.isFailure(parsedPayload)) {
    throw new Error("Google Drive returned a malformed public folder.")
  }
  if (parsedPayload.success[0].length > GOOGLE_DRIVE_PUBLIC_FOLDER_MAX_ITEMS) {
    throw new Error("Google Drive public folder contains too many items.")
  }
  return parsedPayload.success[0].map<GoogleDrivePublicFolderItem>((item) => {
    const result: GoogleDrivePublicFolderItem = {
      id: item[0],
      name: item[2],
      mimeType: item[3],
    }
    const size = Schema.decodeUnknownResult(Schema.Number)(item[13])
    if (Result.isSuccess(size)) {
      result.size = size.success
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
  if (
    new TextEncoder().encode(html).byteLength >
    GOOGLE_DRIVE_PUBLIC_FOLDER_MAX_HTML_BYTES
  ) {
    throw new Error("Google Drive public folder response is too large.")
  }
  const title =
    load(html)("title")
      .first()
      .text()
      .replace(/\s+[–-]\s+Google Drive$/, "") || "Google Drive folder"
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
