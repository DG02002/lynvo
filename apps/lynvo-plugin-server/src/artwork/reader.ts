import type { Decoder } from "@dg02002/lynvo-plugin-server-protocol/decoder"

const CACHE_ORIGIN = "https://artwork.internal"
const KEPT_BODIES = 128
const KEEP_BODY_MS = 60 * 60 * 1000
const FAILURE_BACKOFF_MS = 10_000

interface ReadFailure {
  readonly kind: "failure"
  readonly failureKind: "rate-limited" | "retryable" | "permanent"
  readonly message: string
}

export type ArtworkReadResult<Value> =
  | { readonly kind: "success"; readonly value: Value }
  | ReadFailure

export type ArtworkReader = <Value>(
  path: string,
  schema: Decoder<Value>
) => Promise<ArtworkReadResult<Value>>

interface KeptResult {
  readonly expiresAt: number
  readonly result: ArtworkReadResult<unknown>
}

export type KeptResults = Map<string, KeptResult>

const fail = (
  failureKind: ReadFailure["failureKind"],
  message: string
): ReadFailure => ({ kind: "failure", failureKind, message })

const readRetryAfterMs = (response: Response): number => {
  const seconds = Number(response.headers.get("Retry-After"))
  return Number.isFinite(seconds) && seconds > 0
    ? Math.min(seconds * 1000, KEEP_BODY_MS)
    : FAILURE_BACKOFF_MS
}

const isPermanentStatus = (status: number): boolean =>
  status >= 400 && status < 500 && status !== 408 && status !== 429

const readAnswer = async (
  artworkCache: Pick<Fetcher, "fetch">,
  path: string
): Promise<{ result: ArtworkReadResult<unknown>; keepMs: number }> => {
  try {
    const response = await artworkCache.fetch(`${CACHE_ORIGIN}${path}`)
    if (response.ok) {
      return {
        result: { kind: "success", value: await response.json() },
        keepMs: KEEP_BODY_MS,
      }
    }
    await response.body?.cancel()
    const { status } = response
    if (status === 429) {
      return {
        result: fail("rate-limited", "The artwork provider is busy"),
        keepMs: readRetryAfterMs(response),
      }
    }
    return isPermanentStatus(status)
      ? {
          result: fail("permanent", `Artwork request returned ${status}`),
          keepMs: KEEP_BODY_MS,
        }
      : {
          result: fail("retryable", `Artwork request returned ${status}`),
          keepMs: FAILURE_BACKOFF_MS,
        }
  } catch {
    return {
      result: fail("retryable", "The artwork provider is unreachable"),
      keepMs: FAILURE_BACKOFF_MS,
    }
  }
}

export const createArtworkReader = (
  artworkCache: Pick<Fetcher, "fetch">,
  kept: KeptResults = new Map(),
  now: () => number = Date.now
): ArtworkReader => {
  const pending = new Map<string, Promise<ArtworkReadResult<unknown>>>()

  const keep = (path: string, entry: KeptResult): void => {
    kept.delete(path)
    kept.set(path, entry)
    const [oldest] = kept.keys()
    if (kept.size > KEPT_BODIES && oldest !== undefined) {
      kept.delete(oldest)
    }
  }

  const load = async (path: string): Promise<ArtworkReadResult<unknown>> => {
    const { result, keepMs } = await readAnswer(artworkCache, path)
    keep(path, { result, expiresAt: now() + keepMs })
    pending.delete(path)
    return result
  }

  const readPath = async (
    path: string
  ): Promise<ArtworkReadResult<unknown>> => {
    const current = kept.get(path)
    if (current && current.expiresAt > now()) {
      keep(path, current)
      return current.result
    }
    const read = pending.get(path) ?? load(path)
    pending.set(path, read)
    return await read
  }

  return async (path, schema) => {
    const result = await readPath(path)
    if (result.kind === "failure") {
      return result
    }
    const decoded = schema.decode(result.value)
    return decoded.ok
      ? { kind: "success", value: decoded.success }
      : fail("permanent", "The artwork provider sent an unexpected response")
  }
}
