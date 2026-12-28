import { ProtocolError } from "./errors.js"

const ERROR_BODY_LIMIT_BYTES = 16_384
const GONE_STATUSES = new Set([404, 410])
const DENIED_STATUSES = new Set([401, 403, 451])
const BUSY_STATUSES = new Set([408, 425, 429])
const QUOTA_MESSAGE =
  /downloadQuotaExceeded|sharingRateLimitExceeded|\bquota\b[^.<]{0,60}\bexceeded\b|too many users have viewed or downloaded/i

export const createSourceError = (
  status: number,
  body = ""
): ProtocolError | undefined => {
  if (status < 400) {
    return undefined
  }
  if (QUOTA_MESSAGE.test(body)) {
    return new ProtocolError(
      "SOURCE_QUOTA_EXCEEDED",
      "The source has used up the download quota for this file."
    )
  }
  if (GONE_STATUSES.has(status)) {
    return new ProtocolError(
      "SOURCE_NOT_FOUND",
      "The source no longer has this file or page."
    )
  }
  if (DENIED_STATUSES.has(status)) {
    return new ProtocolError("SOURCE_DENIED", "The source refused access.")
  }
  if (BUSY_STATUSES.has(status) || status >= 500) {
    return new ProtocolError(
      "SOURCE_UNAVAILABLE",
      `The source is not working right now (HTTP ${status}).`
    )
  }
  return undefined
}

const readErrorBody = async (response: Response): Promise<string> => {
  const stream: ReadableStream<Uint8Array> | null = response.body
  if (!stream) {
    return ""
  }
  const decoder = new TextDecoder()
  let body = ""
  let remaining = ERROR_BODY_LIMIT_BYTES
  try {
    for await (const chunk of stream) {
      body += decoder.decode(chunk.subarray(0, remaining), { stream: true })
      remaining -= chunk.byteLength
      if (remaining <= 0) {
        break
      }
    }
  } catch {
    return body
  }
  return body
}

export const readSourceError = async (
  response: Response
): Promise<ProtocolError | undefined> =>
  response.ok
    ? undefined
    : createSourceError(response.status, await readErrorBody(response))
