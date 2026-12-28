import { LIBRARY_LIMIT_BYTES } from "../shared/constants"

export class LibraryLimitError extends Error {
  readonly used: number

  constructor(used: number) {
    super(`Library limit reached: ${used} of ${LIBRARY_LIMIT_BYTES} bytes`)
    this.name = "LibraryLimitError"
    this.used = used
  }
}

export const isLibraryLimitError = (
  error: unknown
): error is LibraryLimitError => error instanceof LibraryLimitError

const COUNTED_COLUMNS = {
  links: ["url", "title", "meta_json", "artwork_json"],
  link_files: ["files_json"],
  link_opened: ["url"],
  link_mirrors: ["target", "mirrors_json"],
} as const

const COUNTED_TABLES = Object.entries(COUNTED_COLUMNS).map(
  ([table, columns]) => {
    const measure = (row: string) =>
      columns
        .map((column) => `coalesce(octet_length(${row}.${column}), 0)`)
        .join(" + ")
    return { table, columns, measure, links: table === "links" ? 1 : 0 }
  }
)

const USAGE_TRIGGERS = COUNTED_TABLES.map(
  ({ table, columns, measure, links }) => `
CREATE TRIGGER IF NOT EXISTS usage_${table}_added AFTER INSERT ON ${table} BEGIN
  UPDATE library_usage SET links = links + ${links}, bytes = bytes + ${measure("new")};
END;
CREATE TRIGGER IF NOT EXISTS usage_${table}_changed AFTER UPDATE OF ${columns.join(", ")} ON ${table} BEGIN
  UPDATE library_usage SET bytes = bytes + ${measure("new")} - (${measure("old")});
END;
CREATE TRIGGER IF NOT EXISTS usage_${table}_removed AFTER DELETE ON ${table} BEGIN
  UPDATE library_usage SET links = links - ${links}, bytes = bytes - (${measure("old")});
END;`
).join("")

const MEASURED_USAGE = `SELECT (SELECT count(*) FROM links) AS links, ${COUNTED_TABLES.map(
  ({ table, measure }) =>
    `(SELECT coalesce(sum(${measure(table)}), 0) FROM ${table})`
).join(" + ")} AS bytes`

export interface LibraryUsage {
  readonly [column: string]: SqlStorageValue
  readonly links: number
  readonly bytes: number
}

export const measureLibraryUsage = (sql: SqlStorage): LibraryUsage =>
  sql.exec<LibraryUsage>(MEASURED_USAGE).one()

export const startUsageCount = (sql: SqlStorage): void => {
  const { links, bytes } = measureLibraryUsage(sql)
  sql.exec("DELETE FROM library_usage")
  sql.exec(
    "INSERT INTO library_usage (links, bytes) VALUES (?, ?)",
    links,
    bytes
  )
  sql.exec(USAGE_TRIGGERS)
}

export const readLibraryUsage = (sql: SqlStorage): LibraryUsage =>
  sql.exec<LibraryUsage>("SELECT links, bytes FROM library_usage").one()

export const PLAYBACK_HEADROOM_BYTES = 512 * 1024

export const changeLibrary = <Result>(
  storage: DurableObjectStorage,
  change: () => Result,
  headroomBytes = 0
): Result =>
  storage.transactionSync(() => {
    const before = readLibraryUsage(storage.sql)
    const result = change()
    const after = readLibraryUsage(storage.sql)
    if (
      after.bytes > before.bytes &&
      after.bytes > LIBRARY_LIMIT_BYTES + headroomBytes
    ) {
      throw new LibraryLimitError(after.bytes)
    }
    return result
  })
