export const LIBRARY_LIMIT_BYTES = 3 * 1024 * 1024
export const LIBRARY_LIMIT_LINKS = 1000
export const LINK_LIMIT_BYTES = 256 * 1024

type LimitKind = "bytes" | "links"

export class LibraryLimitError extends Error {
  readonly kind: LimitKind
  readonly used: number
  readonly limit: number

  constructor(kind: LimitKind, used: number, limit: number) {
    super(`Library limit reached: ${used} of ${limit} ${kind}`)
    this.name = "LibraryLimitError"
    this.kind = kind
    this.used = used
    this.limit = limit
  }
}

export class LinkTooLargeError extends Error {
  readonly sizeBytes: number

  constructor(sizeBytes: number) {
    super(`Link uses ${sizeBytes} of ${LINK_LIMIT_BYTES} bytes`)
    this.name = "LinkTooLargeError"
    this.sizeBytes = sizeBytes
  }
}

const USAGE_SQL = `SELECT count(*) AS links, coalesce(sum(
  octet_length(url) + octet_length(coalesce(title, '')) + octet_length(meta_json) + octet_length(coalesce(artwork_json, ''))
), 0) AS bytes FROM links`

export const isLibraryLimitError = (
  error: unknown
): error is LibraryLimitError => error instanceof LibraryLimitError

export const isLinkTooLargeError = (
  error: unknown
): error is LinkTooLargeError => error instanceof LinkTooLargeError

export const readLibraryUsage = (sql: SqlStorage) =>
  sql.exec<{ links: number; bytes: number }>(USAGE_SQL).one()

export const changeLibrary = <Result>(
  storage: DurableObjectStorage,
  change: () => Result
): Result =>
  storage.transactionSync(() => {
    const before = readLibraryUsage(storage.sql)
    const result = change()
    const after = readLibraryUsage(storage.sql)
    if (after.links > before.links && after.links > LIBRARY_LIMIT_LINKS) {
      throw new LibraryLimitError("links", after.links, LIBRARY_LIMIT_LINKS)
    }
    if (after.bytes > before.bytes && after.bytes > LIBRARY_LIMIT_BYTES) {
      throw new LibraryLimitError("bytes", after.bytes, LIBRARY_LIMIT_BYTES)
    }
    return result
  })
