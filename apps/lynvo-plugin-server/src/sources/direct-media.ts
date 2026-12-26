import { ProtocolError } from "@dg02002/lynvo-plugin-server-protocol"

import {
  DIRECT_MEDIA_BLOCKED_EXTENSIONS,
  DIRECT_MEDIA_CONTENT_TYPES,
  DIRECT_MEDIA_RANGE_HEADER,
  MILLISECONDS_EPOCH_THRESHOLD,
  MILLISECONDS_PER_SECOND,
} from "../constants"
import {
  createPluginResponseMetadata,
  getSourceRequestContext,
} from "../plugin-adapter"
import type { PluginAdapterOptions } from "../plugin-adapter"
import { cancelUpstreamResponseBody } from "../upstream-response"
import { decodeUrlComponent } from "../url-policy"
import {
  fetchWithSourceRetries,
  isRetryableSourceStatus,
} from "./fetch-with-retries"
import {
  getResponseFileSize,
  parseContentDispositionFilename,
} from "./media-metadata"
import { readRangeRequestCapability } from "./media-node"

const MAX_SIGNED_URL_DURATION_SECONDS = 31_536_000

const getFilename = (targetUrl: string, headers: Headers): string => {
  const headerFilename = parseContentDispositionFilename(
    headers.get("Content-Disposition")
  )
  if (headerFilename) {
    return headerFilename
  }
  const parsedUrl = new URL(targetUrl)
  const queryDisposition =
    parsedUrl.searchParams.get("response-content-disposition") ??
    parsedUrl.searchParams.get("content-disposition")
  if (queryDisposition) {
    const match = parseContentDispositionFilename(queryDisposition)
    if (match) {
      return match
    }
  }
  const queryFilename =
    parsedUrl.searchParams.get("filename") ?? parsedUrl.searchParams.get("file")
  if (queryFilename) {
    return decodeUrlComponent(queryFilename)
  }
  const pathFilename = parsedUrl.pathname.split("/").at(-1)
  return pathFilename ? decodeUrlComponent(pathFilename) : "Unknown File"
}

const getSignedUrlExpiry = (targetUrl: string, now: number) => {
  const params = new URL(targetUrl).searchParams
  const se = params.get("se")
  if (se) {
    const expiry = Date.parse(se)
    return expiry > now ? { expiry, expirySource: "signed-url" as const } : {}
  }
  for (const provider of ["X-Amz", "X-Goog"]) {
    const seconds = Number(params.get(provider + "-Expires"))
    if (!(seconds > 0 && seconds <= MAX_SIGNED_URL_DURATION_SECONDS)) {
      continue
    }
    const date = params.get(provider + "-Date")
    const start = date
      ? Date.parse(
          date.replace(
            /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,
            "$1-$2-$3T$4:$5:$6Z"
          )
        )
      : now
    const expiry = start + seconds * MILLISECONDS_PER_SECOND
    return expiry > now ? { expiry, expirySource: "signed-url" as const } : {}
  }
  const value =
    params.get("Expires") ?? params.get("expires") ?? params.get("exp")
  return epochExpiry(value, now)
}

const epochExpiry = (value: string | null, now: number) => {
  const timestamp = Number(value)
  if (!value || !Number.isFinite(timestamp) || timestamp <= 0) {
    return {}
  }
  const absoluteExpiry =
    timestamp < MILLISECONDS_EPOCH_THRESHOLD
      ? timestamp * MILLISECONDS_PER_SECOND
      : timestamp
  // A successful probe proves the URL works now. Some hosts put a short
  // relative duration in Expires; preserve it as an estimate instead of
  // interpreting it as a 1970 timestamp. Older values stay unknown because
  // they could be stale absolute timestamps rather than useful durations.
  const isShortRelativeDuration =
    timestamp < MILLISECONDS_EPOCH_THRESHOLD &&
    timestamp <= MAX_SIGNED_URL_DURATION_SECONDS
  const expiry =
    absoluteExpiry <= now && isShortRelativeDuration
      ? now + timestamp * MILLISECONDS_PER_SECOND
      : absoluteExpiry
  if (expiry <= now) {
    return {}
  }
  return {
    expiry,
    expirySource: "signed-url" as const,
  }
}

export const extractDirectMedia = async (options: PluginAdapterOptions) => {
  const sourceRequestContext = getSourceRequestContext(
    options.plugin,
    options.sourceRequestContext
  )
  const response = await fetchWithSourceRetries(
    options.targetUrl,
    {
      headers: {
        "Accept-Encoding": "identity",
        Range: DIRECT_MEDIA_RANGE_HEADER,
      },
    },
    sourceRequestContext
  )
  try {
    if (isRetryableSourceStatus(response)) {
      throw new ProtocolError(
        "TEMPORARY_FAILURE",
        `Direct Media upstream request failed (${response.status}).`
      )
    }
    const contentType =
      response.headers.get("Content-Type")?.toLowerCase() ?? ""
    const filename = getFilename(options.targetUrl, response.headers)
    const isSupportedContent = DIRECT_MEDIA_CONTENT_TYPES.some((candidate) =>
      contentType.startsWith(candidate)
    )
    const isBlockedFilename = DIRECT_MEDIA_BLOCKED_EXTENSIONS.some(
      (extension) => filename.toLowerCase().endsWith(extension)
    )
    if (
      (response.status !== 200 && response.status !== 206) ||
      !isSupportedContent ||
      isBlockedFilename
    ) {
      throw new ProtocolError(
        "UNSUPPORTED_URL",
        "The URL does not point at playable media."
      )
    }

    const node = {
      kind: "playable" as const,
      label: filename,
      url: options.targetUrl,
      status: "up" as const,
      rangeRequest: readRangeRequestCapability(response),
      size: getResponseFileSize(response),
      ...getSignedUrlExpiry(options.targetUrl, Date.now()),
    }
    return {
      plugin: createPluginResponseMetadata(
        options.plugin,
        options.publicAssetOrigin
      ),
      nodes: [node],
      extensions: {},
    }
  } finally {
    await cancelUpstreamResponseBody(response)
  }
}
