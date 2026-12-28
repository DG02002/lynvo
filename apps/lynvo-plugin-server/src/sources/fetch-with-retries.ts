import {
  ProtocolError,
  runWithRetries,
} from "@dg02002/lynvo-plugin-server-protocol"

import {
  EXTRACTION_ELAPSED_TIME_LIMIT_MS,
  UPSTREAM_TIMEOUT_MS,
} from "../constants"
import type { PluginRetryPolicy, SourceRequestContext } from "../plugin-adapter"
import {
  cancelUpstreamResponseBody,
  fetchValidatedUpstream,
  UpstreamResponseError,
} from "../upstream-response"

export const DEFAULT_SOURCE_RETRY_POLICY: PluginRetryPolicy = {
  maxRetries: 2,
  delayMs: 250,
}

export interface FetchWithSourceRetriesOptions extends Partial<SourceRequestContext> {
  readonly requestReplaySafe?: boolean | undefined
  readonly maxRedirects?: number | undefined
  readonly now?: (() => number) | undefined
  readonly sleep?: ((delayMs: number) => Promise<void>) | undefined
}

interface SourceRetryRunOptions {
  readonly maxRetries: number
  readonly decide: Parameters<typeof runWithRetries<Response>>[1]["decide"]
  sleep?: NonNullable<Parameters<typeof runWithRetries<Response>>[1]["sleep"]>
}

const isRetryableSourceStatus = (response: Response): boolean =>
  !response.ok &&
  (response.status === 429 || (response.status >= 500 && response.status < 600))

const serverDelay = (header: string, now: number) =>
  /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - now

const isRetryableFailure = (cause: unknown): boolean =>
  !(cause instanceof ProtocolError || cause instanceof UpstreamResponseError)

export const fetchWithSourceRetries = async (
  targetUrl: string | URL,
  requestOptions: RequestInit,
  options: FetchWithSourceRetriesOptions = {}
): Promise<Response> => {
  const retry = options.retry ?? DEFAULT_SOURCE_RETRY_POLICY
  const method = (requestOptions.method ?? "GET").toUpperCase()
  const isIdempotentMethod = [
    "DELETE",
    "GET",
    "HEAD",
    "OPTIONS",
    "PUT",
  ].includes(method)
  const hasBody =
    requestOptions.body !== undefined && requestOptions.body !== null
  const requestReplaySafe =
    options.requestReplaySafe ?? (isIdempotentMethod && !hasBody)
  const maxRetries = requestReplaySafe ? retry.maxRetries : 0
  const startedAtMs = options.startedAtMs ?? Date.now()
  const now = options.now ?? Date.now
  const getRemainingTimeMs = (): number =>
    EXTRACTION_ELAPSED_TIME_LIMIT_MS - (now() - startedAtMs)
  let pendingRetryResponseBodyCancellation: Promise<void> | undefined

  const execute = async (): Promise<Response> => {
    await pendingRetryResponseBodyCancellation
    pendingRetryResponseBodyCancellation = undefined
    const timeoutMs = Math.floor(
      Math.min(UPSTREAM_TIMEOUT_MS, getRemainingTimeMs())
    )
    if (timeoutMs <= 0) {
      throw new ProtocolError(
        "SOURCE_UNAVAILABLE",
        "The source took too long to answer."
      )
    }

    options.signal?.throwIfAborted()
    const response = await fetchValidatedUpstream(
      targetUrl,
      options.signal
        ? { ...requestOptions, signal: options.signal }
        : requestOptions,
      {
        timeoutMs,
        maxRedirects: options.maxRedirects,
      }
    )
    return response
  }
  const retryOptions: SourceRetryRunOptions = {
    maxRetries,
    decide: (outcome, attempt) => {
      const retryable =
        outcome._tag === "failure"
          ? isRetryableFailure(outcome.cause)
          : isRetryableSourceStatus(outcome.value)
      if (!retryable || options.signal?.aborted) {
        return { retry: false } as const
      }
      const header =
        outcome._tag === "success" && outcome.value.headers.get("Retry-After")
      const minimum = header ? serverDelay(header, now()) : 0
      const delayMs = Math.max(
        minimum || 0,
        Math.floor(
          retry.delayMs * 2 ** (attempt - 1) * (1 + Math.random() * 0.25)
        )
      )
      if (getRemainingTimeMs() <= delayMs) {
        return { retry: false } as const
      }
      if (outcome._tag === "success") {
        pendingRetryResponseBodyCancellation = cancelUpstreamResponseBody(
          outcome.value
        )
      }
      return { retry: true, delayMs } as const
    },
  }
  if (options.sleep !== undefined) {
    retryOptions.sleep = options.sleep
  }
  try {
    return await runWithRetries(execute, retryOptions)
  } catch (error) {
    throw isRetryableFailure(error) && !options.signal?.aborted
      ? new ProtocolError("SOURCE_UNAVAILABLE", "The source did not answer.")
      : error
  }
}
