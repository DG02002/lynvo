import {
  ProtocolError,
  fetchValidatedRedirects,
  readBoundedResponseJson,
  readBoundedResponseText,
  ValidatedFetchError,
} from "@dg02002/lynvo-plugin-server-protocol"
import type {
  JsonValue,
  ValidatedFetchErrorCode,
} from "@dg02002/lynvo-plugin-server-protocol"

import {
  UPSTREAM_REDIRECT_LIMIT,
  UPSTREAM_RESPONSE_BYTE_LIMIT,
  UPSTREAM_TIMEOUT_MS,
} from "./constants"
import { assertSafeUpstreamUrl } from "./url-policy"

const REDIRECT_CREDENTIAL_HEADERS = [
  "Authorization",
  "Cookie",
  "od-protected-token",
] as const

export class UpstreamPolicyError extends ProtocolError {
  constructor(message: string) {
    super("UNSUPPORTED_URL", message)
  }
}

export class UpstreamRedirectLimitError extends Error {}

export interface FetchValidatedUpstreamOptions {
  readonly timeoutMs?: number
  readonly maxRedirects?: number | undefined
}

const validateUpstreamUrl = (targetUrl: string): URL => {
  try {
    return assertSafeUpstreamUrl(targetUrl)
  } catch {
    throw new UpstreamPolicyError("Upstream destination is not allowed.")
  }
}

const UPSTREAM_ERROR_MESSAGES = {
  TOO_MANY_REDIRECTS: "Upstream redirect limit exceeded.",
  INVALID_REDIRECT: "Upstream redirect omitted its destination.",
  RESPONSE_TOO_LARGE: "Upstream response exceeded its byte limit.",
} satisfies Readonly<Record<ValidatedFetchErrorCode, string>>

const throwUpstreamError = (error: ValidatedFetchError): never => {
  const message = UPSTREAM_ERROR_MESSAGES[error.code]
  if (error.code === "TOO_MANY_REDIRECTS") {
    throw new UpstreamRedirectLimitError(message)
  }
  throw new Error(message)
}

const withUpstreamErrors = async <Value>(
  operation: () => Promise<Value>
): Promise<Value> => {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof ValidatedFetchError) {
      throwUpstreamError(error)
    }
    throw error
  }
}

export const fetchValidatedUpstream = (
  targetUrl: string | URL,
  options: RequestInit,
  fetchOptions: FetchValidatedUpstreamOptions = {}
): Promise<Response> =>
  withUpstreamErrors(() =>
    fetchValidatedRedirects(targetUrl, options, {
      validateUrl: (value) => validateUpstreamUrl(value.toString()),
      maxRedirects: fetchOptions.maxRedirects ?? UPSTREAM_REDIRECT_LIMIT,
      timeoutMs: fetchOptions.timeoutMs ?? UPSTREAM_TIMEOUT_MS,
      maximumResponseBytes: UPSTREAM_RESPONSE_BYTE_LIMIT,
      responseBodyMode: "stream",
      stripHeadersOnCrossOrigin: REDIRECT_CREDENTIAL_HEADERS,
    })
  )

/**
 * Release a response after its body is intentionally discarded. Cleanup is
 * best-effort so a stream failure does not replace the adapter's chosen error.
 */
export const cancelUpstreamResponseBody = async (
  response: Response
): Promise<void> => {
  try {
    await response.body?.cancel()
  } catch {
    // Response cleanup must not replace the status-derived adapter result.
  }
}

export const readBoundedUpstreamText = (response: Response): Promise<string> =>
  withUpstreamErrors(() =>
    readBoundedResponseText(response, {
      maximumResponseBytes: UPSTREAM_RESPONSE_BYTE_LIMIT,
    })
  )

export const readBoundedUpstreamJson = (
  response: Response
): Promise<JsonValue> =>
  withUpstreamErrors(() =>
    readBoundedResponseJson(response, {
      maximumResponseBytes: UPSTREAM_RESPONSE_BYTE_LIMIT,
    })
  )
