import {
  collectHtml,
  ProtocolError,
  readSourceError,
} from "@dg02002/lynvo-plugin-server-protocol"
import type {
  MediaNode,
  ExtractSuccessResponse,
} from "@dg02002/lynvo-plugin-server-protocol"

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
import {
  assertSafeUpstreamUrl,
  decodeUrlComponent,
  encodeUrlPathSegment,
} from "../url-policy"
import { fetchWithSourceRetries } from "./fetch-with-retries"
import { formatFileSize } from "./file-size"
import { getLastPathSegment } from "./media-metadata"
import { createSourceFolderNodes } from "./media-node"
import type { SourceFolderNodeInput } from "./media-node"
import { describeCompleteness, paginateUpstream } from "./pagination"
import type { PaginatedNodes, UpstreamPage } from "./pagination"
import { isVideoFile } from "./video-file"

interface OneDriveItem {
  readonly name: string
  readonly id: string
  readonly folder?: unknown
  readonly file?: unknown
  readonly size?: string | number
}

interface OneDriveApiResponse {
  readonly folder?: { readonly value: ReadonlyArray<OneDriveItem> }
  readonly file?: OneDriveItem
  readonly next?: string
  readonly error?: string
}

export interface OneDriveNodeOptions {
  readonly items: ReadonlyArray<OneDriveItem>
  readonly currentPath: string
  readonly origin: string
  readonly hashedPassword: string
}

interface OneDrivePageOptions {
  readonly origin: string
  readonly path: string
  readonly headers: HeadersInit
  readonly hashedPassword: string
  readonly initialToken?: string
  readonly sourceRequestContext: SourceRequestContext
}

interface OneDrivePageRequestOptions {
  readonly origin: string
  readonly path: string
  readonly nextToken: string
  readonly headers: HeadersInit
  readonly sourceRequestContext: SourceRequestContext
}

interface OneDriveResponseNodeOptions {
  readonly result: OneDriveApiResponse
  readonly path: string
  readonly origin: string
  readonly hashedPassword: string
}

const isItem = (value: unknown): value is OneDriveItem =>
  Boolean(value) &&
  typeof value === "object" &&
  value !== null &&
  "id" in value &&
  typeof value.id === "string" &&
  "name" in value &&
  typeof value.name === "string" &&
  (!("size" in value) ||
    typeof value.size === "string" ||
    typeof value.size === "number")
const isPage = (value: unknown): value is OneDriveApiResponse => {
  if (
    !value ||
    typeof value !== "object" ||
    ("next" in value && typeof value.next !== "string")
  ) {
    return false
  }
  if ("folder" in value) {
    const { folder } = value
    return (
      !!folder &&
      typeof folder === "object" &&
      "value" in folder &&
      Array.isArray(folder.value) &&
      folder.value.every(isItem)
    )
  }
  return "file" in value && isItem(value.file)
}

const sha256 = async (message: string): Promise<string> => {
  const hashBuffer = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(message)
  )
  return Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
}

const encodeOneDrivePath = (path: string): string =>
  path.split("/").map(encodeUrlPathSegment).join("/")

export const createOneDriveNodes = ({
  items,
  currentPath,
  origin,
  hashedPassword,
}: OneDriveNodeOptions): Array<MediaNode> =>
  createSourceFolderNodes(
    items.flatMap<SourceFolderNodeInput>((item) => {
      if (item.folder) {
        const nextPath = currentPath.endsWith("/")
          ? currentPath + item.name
          : `${currentPath}/${item.name}`
        return [
          {
            kind: "folder",
            id: item.id,
            label: item.name,
            nodeUrl: `${origin}${encodeOneDrivePath(nextPath)}`,
          },
        ]
      }

      if (!item.file || !isVideoFile(item.name)) {
        return []
      }

      const size = formatFileSize(item.size)
      const fullPath = currentPath.endsWith("/")
        ? currentPath + item.name
        : `${currentPath}/${item.name}`
      const playableUrl = new URL("/api/raw/", origin)
      playableUrl.searchParams.set("path", fullPath)
      if (hashedPassword) {
        playableUrl.searchParams.set("odpt", hashedPassword)
      }
      return [
        {
          kind: "file",
          id: item.id,
          label: item.name,
          mediaUrl: playableUrl.toString(),
          size,
          rangeRequest: "unknown",
        },
      ]
    })
  )

const extractOneDriveNextData = async (html: string) => {
  const parts: Array<string> = []
  await collectHtml(html, {
    "script#__NEXT_DATA__": {
      text(chunk) {
        parts.push(chunk.text)
      },
    },
  })
  if (!parts.length) {
    return undefined
  }
  const data: unknown = JSON.parse(parts.join(""))
  if (
    data &&
    typeof data === "object" &&
    "props" in data &&
    data.props &&
    typeof data.props === "object" &&
    "pageProps" in data.props &&
    isPage(data.props.pageProps)
  ) {
    return data.props.pageProps
  }
  return undefined
}

const passwordRequiredError = (): ProtocolError =>
  new ProtocolError(
    "PASSWORD_REQUIRED",
    "Password is required for this resource."
  )

const invalidPasswordError = (): ProtocolError =>
  new ProtocolError("INVALID_PASSWORD", "The supplied password was rejected.")

const readOneDrivePage = async ({
  origin,
  path,
  nextToken,
  headers,
  sourceRequestContext,
}: OneDrivePageRequestOptions): Promise<OneDriveApiResponse> => {
  const apiUrl = new URL("/api", origin)
  apiUrl.searchParams.set("path", path)
  if (nextToken) {
    apiUrl.searchParams.set("next", nextToken)
  }
  const fetchPage = async (url: URL) => {
    const response = await fetchWithSourceRetries(
      url.toString(),
      { headers },
      sourceRequestContext
    )
    if (response.status === 401) {
      await cancelUpstreamResponseBody(response)
      throw new Headers(headers).has("od-protected-token")
        ? invalidPasswordError()
        : passwordRequiredError()
    }
    if (!response.ok) {
      const canTryPage =
        !nextToken &&
        url.pathname === "/api" &&
        (response.status === 404 || response.status === 405)
      if (canTryPage) {
        await cancelUpstreamResponseBody(response)
        return undefined
      }
      throw (
        (await readSourceError(response)) ??
        new Error("OneDrive Index upstream request failed.")
      )
    }
    const body = await readBoundedUpstreamText(response)
    if (body.trimStart().startsWith("<")) {
      return extractOneDriveNextData(body)
    }
    const data: unknown = JSON.parse(body)
    return isPage(data) ? data : undefined
  }
  const page = await fetchPage(apiUrl)
  if (page) {
    return page
  }
  if (!nextToken) {
    const fallback = new URL(origin)
    fallback.pathname = path
    const htmlPage = await fetchPage(fallback)
    if (htmlPage) {
      return htmlPage
    }
  }
  throw new Error("OneDrive Index returned malformed JSON.")
}

const createOneDriveResponseNodes = ({
  result,
  path,
  origin,
  hashedPassword,
}: OneDriveResponseNodeOptions): Array<MediaNode> => {
  if (result.folder && Array.isArray(result.folder.value)) {
    return createOneDriveNodes({
      items: result.folder.value,
      currentPath: path,
      origin,
      hashedPassword,
    })
  }
  if (result.file) {
    const parentPath = path.slice(0, Math.max(0, path.lastIndexOf("/")))
    return createOneDriveNodes({
      items: [result.file],
      currentPath: parentPath,
      origin,
      hashedPassword,
    })
  }
  throw new Error("OneDrive Index returned an unsupported payload.")
}

const fetchOneDrivePage = async ({
  origin,
  path,
  headers,
  hashedPassword,
  initialToken = "",
  sourceRequestContext,
}: OneDrivePageOptions): Promise<PaginatedNodes<MediaNode>> => {
  const fetchPage = async (
    nextToken: string
  ): Promise<UpstreamPage<OneDriveApiResponse>> => {
    const result = await readOneDrivePage({
      origin,
      path,
      nextToken,
      headers,
      sourceRequestContext,
    })
    return {
      value: result,
      nextToken: result.next,
    }
  }

  return paginateUpstream(
    fetchPage,
    (result) =>
      createOneDriveResponseNodes({
        result,
        path,
        origin,
        hashedPassword,
      }),
    {
      sourceName: "OneDrive Index",
      initialToken,
      startedAtMs: sourceRequestContext.startedAtMs,
      onFirstPages: sourceRequestContext.onFirstPages,
      signal: sourceRequestContext.signal,
    }
  )
}

export const extractOneDriveIndex = async ({
  request,
  targetUrl,
  plugin,
  publicAssetOrigin,
  sourceRequestContext: providedSourceRequestContext,
}: PluginAdapterOptions): Promise<ExtractSuccessResponse> => {
  const sourceRequestContext = getSourceRequestContext(
    plugin,
    providedSourceRequestContext
  )
  const parsedUrl = assertSafeUpstreamUrl(targetUrl)
  const path = decodeUrlComponent(parsedUrl.pathname)
  const password = request.password ?? ""
  const hashedPassword = password ? await sha256(password) : ""
  const headers = hashedPassword
    ? { "od-protected-token": hashedPassword }
    : undefined
  const requestHeaders = headers ?? {}
  const folder = await fetchOneDrivePage({
    origin: parsedUrl.origin,
    path,
    headers: requestHeaders,
    hashedPassword,
    sourceRequestContext,
  })
  const pageTitle = getLastPathSegment(parsedUrl.pathname, "OneDrive Index")
  return {
    plugin: createPluginResponseMetadata(plugin, publicAssetOrigin, pageTitle),
    nodes: folder.nodes,
    extensions: describeCompleteness(folder),
  }
}
