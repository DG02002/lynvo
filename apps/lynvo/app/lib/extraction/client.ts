import {
  ERROR_CODES,
  runWithRetries,
} from "@dg02002/lynvo-plugin-server-protocol"
import {
  choices,
  flag,
  list,
  literal,
  numeric,
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { extractedLinkSchema } from "~shared/extracted-link"
import { parseRetryAfterMs } from "~shared/retry"

import { metadataSchema } from "~/features/links/storage-schemas"
import type { MetaData } from "~/features/links/types"
import { ApiClientError, requestJson } from "~/lib/api/client"
import { showWarningToast } from "~/lib/toast-notifications"

import { ExtractionCommandError } from "./errors"
import { resolveMetadataIconUrls } from "./metadata-icon-urls"

const extractionResultSchema = struct({
  links: list(extractedLinkSchema),
  meta: optional(metadataSchema),
  isIncomplete: optional(flag),
})

const unauthorizedErrorSchema = struct({
  _tag: literal("UnauthorizedError"),
  message: text,
})

const extractionErrorSchema = struct({
  _tag: literal("ExtractionError"),
  message: choices(ERROR_CODES),
})

const usageLimitErrorSchema = struct({
  _tag: literal("UsageLimitError"),
  message: text,
  retryAfterSeconds: numeric,
})

const EXTRACTION_REQUEST_TIMEOUT_MS = 50_000
const EXTRACTION_MAX_RETRIES = 2
const EXTRACTION_RETRY_BASE_DELAY_MS = 250
const EXTRACTION_RETRY_JITTER_MS = 250
const EXTRACTION_MAX_RETRY_AFTER_MS = 20_000

type RetryableExtractionFailure =
  | {
      kind: "transient"
      retryAfterMs?: number
    }
  | {
      kind: "rate-limited"
      retryAfterMs?: number
    }

const getApiResponse = (
  cause: unknown
): { readonly status: number; readonly headers: Headers } | undefined =>
  cause instanceof ApiClientError
    ? { status: cause.status, headers: cause.headers }
    : undefined

type UsageLimitError = typeof usageLimitErrorSchema.Type

const decodeUsageLimitError = (cause: unknown): UsageLimitError | undefined => {
  const usageLimit = usageLimitErrorSchema.decode(cause)
  return usageLimit.ok ? usageLimit.success : undefined
}

const getRetryAfterMs = (
  response: ReturnType<typeof getApiResponse>,
  usageLimit: UsageLimitError | undefined
): number | undefined => {
  const headerDelay = parseRetryAfterMs(
    response?.headers.get("retry-after") ?? undefined
  )
  if (headerDelay !== undefined) {
    return headerDelay
  }
  return usageLimit
    ? Math.max(0, usageLimit.retryAfterSeconds * 1000)
    : undefined
}

const getRetryableFailure = (
  cause: unknown
): RetryableExtractionFailure | undefined => {
  const response = getApiResponse(cause)
  const usageLimit = decodeUsageLimitError(cause)
  const retryAfterMs = getRetryAfterMs(response, usageLimit)
  if (response?.status === 429) {
    return { kind: "rate-limited", retryAfterMs }
  }
  if (response?.status === 503) {
    return { kind: "transient", retryAfterMs }
  }
  if (isAbortOrTimeoutError(cause)) {
    return { kind: "transient" }
  }
  if (cause instanceof TypeError) {
    return { kind: "transient" }
  }
  return usageLimit ? { kind: "rate-limited", retryAfterMs } : undefined
}

const retryJitterMs = (): number =>
  Math.floor(Math.random() * EXTRACTION_RETRY_JITTER_MS)

const retryDelayMs = (retryNumber: number): number =>
  EXTRACTION_RETRY_BASE_DELAY_MS * 2 ** (retryNumber - 1) + retryJitterMs()

const retryableDelayMs = (
  retryAfterMs: number | undefined,
  retryNumber: number
): number | undefined => {
  if (retryAfterMs === undefined) {
    return retryDelayMs(retryNumber)
  }
  if (
    retryAfterMs + EXTRACTION_RETRY_JITTER_MS >
    EXTRACTION_MAX_RETRY_AFTER_MS
  ) {
    return undefined
  }
  return retryAfterMs + retryJitterMs()
}

const isAbortOrTimeoutError = (cause: unknown): boolean => {
  return (
    (cause instanceof Error || cause instanceof DOMException) &&
    (cause.name === "AbortError" || cause.name === "TimeoutError")
  )
}

const toExtractionCommandError = (
  cause: unknown,
  retryableFailure?: RetryableExtractionFailure
): ExtractionCommandError | undefined => {
  if (retryableFailure?.kind === "rate-limited") {
    return new ExtractionCommandError({ failure: { kind: "rate-limited" } })
  }
  if (retryableFailure?.kind === "transient") {
    return new ExtractionCommandError({ failure: { kind: "transient" } })
  }

  const unauthorized = unauthorizedErrorSchema.decode(cause)
  if (unauthorized.ok) {
    return new ExtractionCommandError({ failure: { kind: "session-expired" } })
  }

  const extraction = extractionErrorSchema.decode(cause)
  if (extraction.ok && extraction.success.message === "TEMPORARY_FAILURE") {
    return new ExtractionCommandError({
      failure: { kind: "plugin-server-down" },
    })
  }

  return undefined
}

const runWithExtractionResilience = async <Value>(
  execute: () => Promise<Value>
): Promise<Value> => {
  try {
    return await runWithRetries(execute, {
      maxRetries: EXTRACTION_MAX_RETRIES,
      decide: (outcome, retryNumber) => {
        if (outcome._tag === "success") {
          return { retry: false }
        }
        const retryableFailure = getRetryableFailure(outcome.cause)
        if (!retryableFailure) {
          return { retry: false }
        }
        const delayMs = retryableDelayMs(
          retryableFailure.retryAfterMs,
          retryNumber
        )
        return delayMs === undefined
          ? { retry: false }
          : { retry: true, delayMs }
      },
    })
  } catch (error) {
    const retryableFailure = getRetryableFailure(error)
    throw toExtractionCommandError(error, retryableFailure) ?? error
  }
}

const createExtractionRequestHeaders = () => ({
  "x-request-id": crypto.randomUUID(),
})

const runWithExtractionTimeout = async <Value>(
  execute: (signal: AbortSignal) => Promise<Value>
): Promise<Value> => {
  const controller = new AbortController()
  const timeoutId = setTimeout(
    () => controller.abort(),
    EXTRACTION_REQUEST_TIMEOUT_MS
  )
  try {
    return await execute(controller.signal)
  } finally {
    clearTimeout(timeoutId)
  }
}

const resolveClientMetadataIconUrls = (metadata: MetaData) =>
  globalThis.window === undefined
    ? metadata
    : resolveMetadataIconUrls(metadata, window.location.href)

export const defaultExtractionClient: ExtractionTransport = {
  extract: async (payload) => {
    const headers = createExtractionRequestHeaders()
    const result = await runWithExtractionResilience(() =>
      runWithExtractionTimeout((signal) =>
        requestJson(
          "/api/extract",
          { method: "POST", payload, headers, signal },
          extractionResultSchema
        )
      )
    )
    if (result.isIncomplete) {
      showWarningToast({
        title: "Only part of this folder loaded",
        description: "It has more files than could be read in time.",
      })
    }
    return {
      links: [...result.links],
      meta: result.meta && resolveClientMetadataIconUrls(result.meta),
      isIncomplete: result.isIncomplete,
    }
  },
}
