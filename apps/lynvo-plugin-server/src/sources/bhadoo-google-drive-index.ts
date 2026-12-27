import {
  ProtocolError,
  readSourceError,
} from "@dg02002/lynvo-plugin-server-protocol"
import type {
  MediaNode,
  JsonObject,
  ExtractSuccessResponse,
  HttpBasicAuth,
} from "@dg02002/lynvo-plugin-server-protocol"

import { createBasicAuthorization } from "../auth"
import {
  GOOGLE_DRIVE_FOLDER_MIME_TYPE,
  BHADOO_FALLBACK_API_PATH,
  BHADOO_FALLBACK_PATH,
  BHADOO_REVERSE_ENVELOPE_PREFIX_CHARACTER_COUNT,
  BHADOO_REVERSE_ENVELOPE_SUFFIX_CHARACTER_COUNT,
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
  readBoundedUpstreamJson,
  readBoundedUpstreamText,
  UpstreamRedirectLimitError,
} from "../upstream-response"
import { assertSafeUpstreamUrl, encodeUrlPathSegment } from "../url-policy"
import { extractDirectMedia } from "./direct-media"
import { fetchWithSourceRetries } from "./fetch-with-retries"
import { formatFileSize } from "./file-size"
import { getLastPathSegment } from "./media-metadata"
import { createSourceFolderNodes } from "./media-node"
import type { SourceFolderNodeInput } from "./media-node"
import { describeCompleteness, paginateUpstream } from "./pagination"
import type { PaginatedNodes, UpstreamPage } from "./pagination"
import { isVideoFile } from "./video-file"

export interface BhadooGoogleDriveItem {
  id: string
  name: string
  mimeType: string
  link?: string | null
  size?: string
}

export interface BhadooGoogleDriveListResponse {
  nextPageToken: string | null
  curPageIndex: number
  data?: { files?: ReadonlyArray<BhadooGoogleDriveItem> }
  error?: { code?: number; message?: string }
}

type BhadooDialect = "json" | "envelope"

interface BhadooPost {
  readonly endpoint: URL
  readonly contentType: string
  readonly body: string
  readonly signal?: AbortSignal
}

type BhadooRequester = (post: BhadooPost) => Promise<Response>

interface BhadooPageRequestOptions {
  readonly endpointUrl: URL
  readonly fallbackId?: string
  readonly requestPage: BhadooRequester
  readonly pageToken: string
  readonly pageIndex: number
  readonly isSignedIn: boolean
}

interface BhadooPageRequestBody {
  readonly id?: string
  readonly type?: "folder"
  readonly password: string
  readonly page_token: string
  readonly page_index: number
}

interface BhadooFallbackItemRequestOptions {
  readonly endpointUrl: URL
  readonly fallbackId: string
  readonly requestPage: BhadooRequester
}

interface BhadooFolderTarget {
  readonly endpointUrl: URL
  readonly fallbackId?: string
}

interface BhadooPaginationOptions extends SourceRequestContext {
  readonly endpointUrl: URL
  readonly fallbackId?: string
  readonly requestPage: BhadooRequester
  readonly folderUrl: URL
  readonly isSignedIn: boolean
}

interface BhadooFileResponseOptions {
  readonly filename: string
  readonly folderUrl: URL
  readonly plugin: PluginAdapterOptions["plugin"]
  readonly publicAssetOrigin?: string
}

const record = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const readItem = (value: unknown): BhadooGoogleDriveItem => {
  if (
    !record(value) ||
    typeof value.id !== "string" ||
    typeof value.name !== "string" ||
    typeof value.mimeType !== "string" ||
    (value.link !== undefined &&
      value.link !== null &&
      typeof value.link !== "string") ||
    (value.size !== undefined && typeof value.size !== "string")
  ) {
    throw new Error("Invalid Bhadoo item.")
  }
  return {
    id: value.id,
    name: value.name,
    mimeType: value.mimeType,
    ...(value.link === undefined ? null : { link: value.link }),
    ...(value.size === undefined ? null : { size: value.size }),
  }
}

const readListing = (value: unknown): BhadooGoogleDriveListResponse => {
  if (
    !record(value) ||
    typeof value.curPageIndex !== "number" ||
    (value.nextPageToken !== null && typeof value.nextPageToken !== "string")
  ) {
    throw new Error("Invalid Bhadoo page.")
  }
  const result: BhadooGoogleDriveListResponse = {
    curPageIndex: value.curPageIndex,
    nextPageToken: value.nextPageToken,
  }
  const { data, error } = value
  if (data !== undefined) {
    if (
      !record(data) ||
      (data.files !== undefined && !Array.isArray(data.files))
    ) {
      throw new Error("Invalid Bhadoo file list.")
    }
    result.data = { files: data.files?.map(readItem) ?? [] }
  }
  if (error !== undefined) {
    if (
      !record(error) ||
      (error.code !== undefined && typeof error.code !== "number") ||
      (error.message !== undefined && typeof error.message !== "string")
    ) {
      throw new Error("Invalid Bhadoo error.")
    }
    result.error = {
      ...(error.code === undefined ? null : { code: error.code }),
      ...(error.message === undefined ? null : { message: error.message }),
    }
  }
  return result
}

export const getBhadooPathFilename = (url: string | URL): string => {
  const parsedUrl = typeof url === "string" ? new URL(url) : url
  return getLastPathSegment(parsedUrl.pathname, "Google Drive Index")
}

const isBhadooFallbackUrl = (url: URL): boolean =>
  url.pathname.toLowerCase() === BHADOO_FALLBACK_PATH

const createBhadooFolderNodeUrl = (
  folderUrl: URL,
  item: BhadooGoogleDriveItem
): string => {
  if (isBhadooFallbackUrl(folderUrl)) {
    const nodeUrl = new URL(folderUrl.origin)
    nodeUrl.pathname = BHADOO_FALLBACK_PATH
    nodeUrl.searchParams.set("id", item.id)
    return nodeUrl.toString()
  }

  const pathname = folderUrl.pathname.endsWith("/")
    ? folderUrl.pathname
    : `${folderUrl.pathname}/`
  const nodeUrl = new URL(folderUrl.origin)
  nodeUrl.pathname = `${pathname}${encodeUrlPathSegment(item.name)}/`
  return nodeUrl.toString()
}

export const formatBhadooFileSize = (size?: string): string | undefined => {
  return formatFileSize(size)
}

export const createBhadooNodes = (
  items: ReadonlyArray<BhadooGoogleDriveItem>,
  folderUrl: URL
): Array<MediaNode> =>
  createSourceFolderNodes(
    items.flatMap<SourceFolderNodeInput>((item) => {
      if (item.mimeType === GOOGLE_DRIVE_FOLDER_MIME_TYPE) {
        return [
          {
            kind: "folder",
            id: item.id,
            label: item.name,
            nodeUrl: createBhadooFolderNodeUrl(folderUrl, item),
          },
        ]
      }
      if (!isVideoFile(item.name)) {
        return []
      }
      const size = formatBhadooFileSize(item.size)
      const playableUrl = item.link
        ? new URL(item.link, folderUrl)
        : new URL(
            encodeUrlPathSegment(item.name),
            folderUrl.toString().endsWith("/") ? folderUrl : `${folderUrl}/`
          )
      playableUrl.username = ""
      playableUrl.password = ""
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

const envelopeDecoder = new TextDecoder()
const envelopeEncoder = new TextEncoder()
export const decodeBhadooReverseEnvelope = (
  encodedResponse: string
): BhadooGoogleDriveListResponse => {
  const bytes = envelopeEncoder.encode(encodedResponse)
  bytes.reverse()
  const base64 = envelopeDecoder.decode(
    bytes.subarray(
      BHADOO_REVERSE_ENVELOPE_PREFIX_CHARACTER_COUNT,
      -BHADOO_REVERSE_ENVELOPE_SUFFIX_CHARACTER_COUNT
    )
  )
  const responseBytes = Uint8Array.fromBase64(base64)
  return readListing(JSON.parse(envelopeDecoder.decode(responseBytes)))
}

const invalidBhadooPassword = () =>
  new ProtocolError(
    "INVALID_PASSWORD",
    "Bhadoo rejected the username or password."
  )

const isClearingCookie = (attributes: ReadonlyArray<string>): boolean =>
  attributes.some((attribute) => {
    const [name, attributeValue] = attribute.trim().split("=", 2)
    const normalizedName = name?.toLowerCase()
    const normalizedValue = attributeValue?.trim()
    if (normalizedName === "max-age") {
      return (
        normalizedValue !== undefined &&
        /^-?\d+$/.test(normalizedValue) &&
        Number(normalizedValue) <= 0
      )
    }
    if (normalizedName === "expires") {
      const expiration = Date.parse(normalizedValue ?? "")
      return Number.isFinite(expiration) && expiration <= Date.now()
    }
    return false
  })

const parseBhadooSessionCookie = (
  header: string
): { readonly name: string; readonly cookie?: string } | undefined => {
  const [cookiePair = "", ...attributes] = header.split(";")
  const cookie = cookiePair.trim()
  const separator = cookie.indexOf("=")
  if (separator <= 0 || !/^[^=\s]+$/.test(cookie.slice(0, separator))) {
    return undefined
  }
  const name = cookie.slice(0, separator)
  const value = cookie.slice(separator + 1).trim()
  return {
    name,
    cookie:
      value && !isClearingCookie(attributes) ? `${name}=${value}` : undefined,
  }
}

const parseBhadooSessionCookies = (
  headers: ReadonlyArray<string>
): Array<string> => {
  const cookiesByName = new Map<string, string>()
  for (const header of headers) {
    const parsedCookie = parseBhadooSessionCookie(header)
    if (!parsedCookie) {
      continue
    }
    if (parsedCookie.cookie) {
      cookiesByName.set(parsedCookie.name, parsedCookie.cookie)
    } else {
      cookiesByName.delete(parsedCookie.name)
    }
  }
  return [...cookiesByName.values()]
}

const readBhadooSession = async (login: Response): Promise<string> => {
  if (!login.headers.get("content-type")?.toLowerCase().includes("json")) {
    await cancelUpstreamResponseBody(login)
    throw invalidBhadooPassword()
  }
  const responseText = await readBoundedUpstreamText(login)
  let ok: boolean
  try {
    const parsed: unknown = JSON.parse(responseText)
    ok = record(parsed) && parsed.ok === true
  } catch {
    throw invalidBhadooPassword()
  }
  if (!ok) {
    throw invalidBhadooPassword()
  }
  const cookies = parseBhadooSessionCookies(login.headers.getSetCookie())
  if (cookies.length === 0) {
    throw new Error("Bhadoo sign-in did not return a session cookie.")
  }
  return cookies.join("; ")
}

const readBhadooLoginPage = async (
  url: URL,
  context: SourceRequestContext
): Promise<string | undefined> => {
  let page: Response
  try {
    page = await fetchWithSourceRetries(
      url,
      {},
      {
        ...context,
        maxRedirects: 0,
      }
    )
  } catch (error) {
    if (error instanceof UpstreamRedirectLimitError) {
      return undefined
    }
    throw error
  }
  if (
    !(page.ok || page.status === 401) ||
    !page.headers.get("content-type")?.toLowerCase().includes("text/html")
  ) {
    await cancelUpstreamResponseBody(page)
    return undefined
  }
  const html = await readBoundedUpstreamText(page)
  return /<form\b[^>]*\bid=["']login-form["']/i.test(html) ? html : undefined
}

const loginToBhadoo = async (
  origin: string,
  credentials: HttpBasicAuth,
  context: SourceRequestContext
): Promise<string | undefined> => {
  const url = new URL("/login", origin)
  if ((await readBhadooLoginPage(url, context)) === undefined) {
    return undefined
  }

  let login: Response
  try {
    login = await fetchWithSourceRetries(
      url,
      {
        method: "POST",
        body: new URLSearchParams({
          username: credentials.username,
          password: credentials.password,
        }),
      },
      { ...context, maxRedirects: 0 }
    )
  } catch (error) {
    if (error instanceof UpstreamRedirectLimitError) {
      throw invalidBhadooPassword()
    }
    throw error
  }
  if (login.status === 401 || login.status === 403) {
    await cancelUpstreamResponseBody(login)
    throw invalidBhadooPassword()
  }
  if (!login.ok) {
    await cancelUpstreamResponseBody(login)
    throw new Error(`Bhadoo sign-in failed (${login.status}).`)
  }
  return readBhadooSession(login)
}

const sessions = new Map<string, { cookie: string; until: number }>()
const dialects = new Map<string, { dialect: BhadooDialect; until: number }>()
const DIALECT_HEAD_START_MS = 300

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

const remember = <T>(cache: Map<string, T>, key: string, value: T) => {
  if (cache.size >= 128) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) {
      cache.delete(oldest)
    }
  }
  cache.set(key, value)
}

const sessionKey = async (origin: string, credentials: HttpBasicAuth) => {
  const bytes = new TextEncoder().encode(
    JSON.stringify([origin, credentials.username, credentials.password])
  )
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).toHex()
}

const activeCookie = (key: string | undefined) => {
  const cached = key && sessions.get(key)
  return cached && cached.until > Date.now() ? cached.cookie : undefined
}

const anySignal = (
  first: AbortSignal | undefined,
  second: AbortSignal | undefined
): AbortSignal | undefined =>
  first && second ? AbortSignal.any([first, second]) : (first ?? second)

const createBhadooRequester = (
  origin: string,
  credentials: HttpBasicAuth | undefined,
  context: SourceRequestContext
): BhadooRequester => {
  const basicHeaders: Record<string, string> = credentials
    ? {
        Authorization: createBasicAuthorization(
          credentials.username,
          credentials.password
        ),
      }
    : {}
  const keyPromise = credentials && sessionKey(origin, credentials)
  return async ({ endpoint, contentType, body, signal }) => {
    const key = await keyPromise
    let session = activeCookie(key)
    const send = () =>
      fetchWithSourceRetries(
        endpoint,
        {
          method: "POST",
          headers: {
            "Content-Type": contentType,
            ...(session ? { Cookie: session } : basicHeaders),
          },
          body,
        },
        {
          ...context,
          signal: anySignal(context.signal, signal),
          requestReplaySafe: true,
          ...(contentType === "application/json"
            ? { retry: { maxRetries: 0, delayMs: 0 } }
            : null),
        }
      )
    const response = await send()
    if (response.status !== 401) {
      return response
    }
    await cancelUpstreamResponseBody(response)
    if (!credentials || !key) {
      throw new ProtocolError(
        "AUTH_REQUIRED",
        "This Bhadoo Index requires sign-in."
      )
    }
    sessions.delete(key)
    if (!response.headers.has("www-authenticate")) {
      session = await loginToBhadoo(origin, credentials, context)
      if (session) {
        const authenticated = await send()
        if (authenticated.status !== 401) {
          if (authenticated.ok) {
            remember(sessions, key, {
              cookie: session,
              until: Date.now() + 60_000,
            })
          }
          return authenticated
        }
        await cancelUpstreamResponseBody(authenticated)
      }
    }
    throw new ProtocolError(
      "INVALID_PASSWORD",
      "Bhadoo rejected the username or password."
    )
  }
}

const createBhadooPageRequestBody = (
  fallbackId: string | undefined,
  pageToken: string,
  pageIndex: number
): BhadooPageRequestBody =>
  fallbackId
    ? {
        id: fallbackId,
        type: "folder",
        password: "",
        page_token: pageToken,
        page_index: pageIndex,
      }
    : {
        password: "",
        page_token: pageToken,
        page_index: pageIndex,
      }

const createBhadooPageFormBody = (
  fallbackId: string | undefined,
  pageToken: string,
  pageIndex: number
): string => {
  const body = new URLSearchParams()
  if (fallbackId) {
    body.set("id", fallbackId)
    body.set("type", "folder")
  }
  body.set("password", "")
  body.set("page_token", pageToken)
  body.set("page_index", String(pageIndex))
  return body.toString()
}

const createBhadooFolderTarget = (folderUrl: URL): BhadooFolderTarget => {
  if (!isBhadooFallbackUrl(folderUrl)) {
    return { endpointUrl: folderUrl }
  }

  const fallbackId = folderUrl.searchParams.get("id")
  if (!fallbackId) {
    throw new ProtocolError(
      "UNSUPPORTED_URL",
      "Bhadoo fallback URL does not contain a folder id."
    )
  }

  const endpointUrl = new URL(folderUrl)
  endpointUrl.pathname = BHADOO_FALLBACK_API_PATH
  endpointUrl.search = ""
  endpointUrl.hash = ""
  return { endpointUrl, fallbackId }
}

class DialectError extends Error {
  readonly sourceError?: ProtocolError

  constructor(message: string, sourceError?: ProtocolError) {
    super(message)
    this.sourceError = sourceError
  }
}

const isUnavailable = (error: unknown): boolean =>
  error instanceof ProtocolError && error.code === "SOURCE_UNAVAILABLE"

const throwDialectFailure = (errors: ReadonlyArray<unknown>): never => {
  const known = errors.flatMap((error) =>
    error instanceof DialectError ? (error.sourceError ?? []) : []
  )
  throw (
    known.find((error) => !isUnavailable(error)) ?? known.at(-1) ?? errors[1]
  )
}

const requestDialect = async (
  dialect: BhadooDialect,
  options: BhadooPageRequestOptions,
  signal: AbortSignal
): Promise<BhadooGoogleDriveListResponse> => {
  const { endpointUrl, fallbackId, requestPage, pageToken, pageIndex } = options
  const response = await requestPage({
    endpoint: endpointUrl,
    signal,
    ...(dialect === "json"
      ? {
          contentType: "application/json",
          body: JSON.stringify(
            createBhadooPageRequestBody(fallbackId, pageToken, pageIndex)
          ),
        }
      : {
          contentType: "application/x-www-form-urlencoded; charset=UTF-8",
          body: createBhadooPageFormBody(fallbackId, pageToken, pageIndex),
        }),
  })
  if (!response.ok) {
    throw new DialectError(
      `Bhadoo Index upstream request failed (${dialect} ${response.status}).`,
      await readSourceError(response)
    )
  }
  return dialect === "json"
    ? readListing(await readBoundedUpstreamJson(response))
    : decodeBhadooReverseEnvelope(await readBoundedUpstreamText(response))
}

const requestBhadooPage = async (
  options: BhadooPageRequestOptions
): Promise<BhadooGoogleDriveListResponse> => {
  const { origin } = options.endpointUrl
  const known = dialects.get(origin)
  const first = known && known.until > Date.now() ? known.dialect : "json"
  const second = first === "json" ? "envelope" : "json"
  const race = new AbortController()
  const settled = Promise.withResolvers<"failed">()
  const run = async (dialect: BhadooDialect) => {
    const page = await requestDialect(dialect, options, race.signal)
    remember(dialects, origin, { dialect, until: Date.now() + 300_000 })
    return page
  }
  const runFirst = async () => {
    try {
      return await run(first)
    } catch (error) {
      if (
        (error instanceof ProtocolError && !isUnavailable(error)) ||
        (options.isSignedIn && !(error instanceof DialectError))
      ) {
        race.abort(error)
      }
      settled.resolve("failed")
      throw error
    }
  }
  const runSecond = async () => {
    const wait = options.isSignedIn
      ? settled.promise
      : Promise.race([settled.promise, delay(DIALECT_HEAD_START_MS)])
    await wait
    race.signal.throwIfAborted()
    return await run(second)
  }
  try {
    return await Promise.any([runFirst(), runSecond()])
  } catch (error) {
    dialects.delete(origin)
    if (error instanceof AggregateError) {
      throwDialectFailure(error.errors)
    }
    throw error
  } finally {
    race.abort()
    settled.resolve("failed")
  }
}

const requestBhadooFallbackItem = async ({
  endpointUrl,
  fallbackId,
  requestPage,
}: BhadooFallbackItemRequestOptions): Promise<BhadooGoogleDriveItem> => {
  const response = await requestPage({
    endpoint: endpointUrl,
    contentType: "application/json",
    body: JSON.stringify({ id: fallbackId }),
  })
  if (!response.ok) {
    throw (
      (await readSourceError(response)) ??
      new Error(`Bhadoo fallback item request failed (${response.status}).`)
    )
  }
  return readItem(await readBoundedUpstreamJson(response))
}

const createBhadooFileResponse = ({
  filename,
  folderUrl,
  plugin,
  publicAssetOrigin,
}: BhadooFileResponseOptions): ExtractSuccessResponse => {
  const playableUrl = new URL(folderUrl)
  const actionValues = playableUrl.searchParams.getAll("a")
  playableUrl.searchParams.delete("a")
  actionValues
    .filter((value) => value !== "view")
    .forEach((value) => playableUrl.searchParams.append("a", value))
  return {
    plugin: createPluginResponseMetadata(plugin, publicAssetOrigin, filename),
    nodes: [{ kind: "playable", label: filename, url: playableUrl.toString() }],
    extensions: {},
  }
}

const fetchBhadooNodes = async ({
  endpointUrl,
  fallbackId,
  requestPage,
  folderUrl,
  startedAtMs,
  isSignedIn,
  onFirstPages,
  signal,
}: BhadooPaginationOptions): Promise<PaginatedNodes<MediaNode>> => {
  let nextPageIndex = 0
  const fetchPage = async (
    pageToken: string
  ): Promise<UpstreamPage<BhadooGoogleDriveListResponse>> => {
    const result = await requestBhadooPage({
      endpointUrl,
      fallbackId,
      requestPage,
      pageToken,
      pageIndex: nextPageIndex,
      isSignedIn,
    })
    if (result.error) {
      throw new Error(
        result.error.message || "Bhadoo Index rejected the request."
      )
    }
    if (!Number.isInteger(result.curPageIndex)) {
      throw new Error("Bhadoo Index returned a malformed page.")
    }
    nextPageIndex = result.curPageIndex + 1
    return {
      value: result,
      nextToken: result.nextPageToken ?? undefined,
    }
  }

  return paginateUpstream(
    fetchPage,
    (result) => createBhadooNodes(result.data?.files ?? [], folderUrl),
    {
      sourceName: "Bhadoo Index",
      startedAtMs,
      onFirstPages,
      signal,
    }
  )
}

export const extractBhadooGoogleDriveIndex = async ({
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
  const folderUrl = assertSafeUpstreamUrl(targetUrl)
  folderUrl.username = ""
  folderUrl.password = ""
  const folderTarget = createBhadooFolderTarget(folderUrl)
  if (folderUrl.pathname.toLowerCase().endsWith("/download.aspx")) {
    return extractDirectMedia({
      request,
      targetUrl: folderUrl.toString(),
      plugin,
      publicAssetOrigin,
      sourceRequestContext,
    })
  }
  const requestPage = createBhadooRequester(
    folderUrl.origin,
    request.basicAuth,
    sourceRequestContext
  )
  const fallbackItem =
    folderTarget.fallbackId && folderUrl.searchParams.has("a")
      ? await requestBhadooFallbackItem({
          endpointUrl: folderTarget.endpointUrl,
          fallbackId: folderTarget.fallbackId,
          requestPage,
        })
      : undefined
  if (fallbackItem) {
    return {
      plugin: createPluginResponseMetadata(
        plugin,
        publicAssetOrigin,
        fallbackItem.name
      ),
      nodes: createBhadooNodes([fallbackItem], folderUrl),
      extensions: {},
    }
  }
  const filename = getBhadooPathFilename(folderUrl)
  const pageTitle = folderTarget.fallbackId ? undefined : filename
  if (!folderUrl.pathname.endsWith("/") && isVideoFile(filename)) {
    return createBhadooFileResponse({
      filename,
      folderUrl,
      plugin,
      publicAssetOrigin,
    })
  }

  const folder = await fetchBhadooNodes({
    endpointUrl: folderTarget.endpointUrl,
    fallbackId: folderTarget.fallbackId,
    requestPage,
    folderUrl,
    startedAtMs: sourceRequestContext.startedAtMs,
    onFirstPages: sourceRequestContext.onFirstPages,
    signal: sourceRequestContext.signal,
    isSignedIn: request.basicAuth !== undefined,
  })

  return {
    plugin: createPluginResponseMetadata(plugin, publicAssetOrigin, pageTitle),
    nodes: folder.nodes,
    extensions: describeCompleteness(folder),
  }
}
