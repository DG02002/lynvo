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

interface KeptRead {
  readonly expiresAt: number
  readonly read: Promise<ArtworkReadResult<unknown>>
}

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

export const createArtworkReader = (
  artworkCache: Pick<Fetcher, "fetch">,
  now: () => number = Date.now
): ArtworkReader => {
  const kept = new Map<string, KeptRead>()

  const keep = (path: string, entry: KeptRead): void => {
    kept.delete(path)
    kept.set(path, entry)
    const [oldest] = kept.keys()
    if (kept.size > KEPT_BODIES && oldest !== undefined) {
      kept.delete(oldest)
    }
  }

  const load = async (path: string): Promise<ArtworkReadResult<unknown>> => {
    let keepMs = FAILURE_BACKOFF_MS
    let result: ArtworkReadResult<unknown>
    try {
      const response = await artworkCache.fetch(`${CACHE_ORIGIN}${path}`)
      if (response.ok) {
        keepMs = KEEP_BODY_MS
        result = { kind: "success", value: await response.json() }
      } else {
        await response.body?.cancel()
        const { status } = response
        if (status === 429) {
          keepMs = readRetryAfterMs(response)
          result = fail("rate-limited", "The artwork provider is busy")
        } else if (isPermanentStatus(status)) {
          keepMs = KEEP_BODY_MS
          result = fail("permanent", `Artwork request returned ${status}`)
        } else {
          result = fail("retryable", `Artwork request returned ${status}`)
        }
      }
    } catch {
      result = fail("retryable", "The artwork provider is unreachable")
    }
    const current = kept.get(path)
    if (current) {
      keep(path, { ...current, expiresAt: now() + keepMs })
    }
    return result
  }

  return async (path, schema) => {
    const current = kept.get(path)
    const entry =
      current && current.expiresAt > now()
        ? current
        : { expiresAt: Number.POSITIVE_INFINITY, read: load(path) }
    keep(path, entry)
    const result = await entry.read
    if (result.kind === "failure") {
      return result
    }
    const decoded = schema.decode(result.value)
    return decoded.ok
      ? { kind: "success", value: decoded.success }
      : fail("permanent", "The artwork provider sent an unexpected response")
  }
}
