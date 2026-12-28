import { linkFilesSchema } from "~shared/api-contracts"
import type { LinkCard } from "~shared/api-contracts"
import type { ExtractedLink } from "~shared/extracted-link"
import { getLinkTitle, hasTemporaryTitle } from "~shared/link-title"

import { createLinkCard, LINK_CARD_REVISION } from "~/features/links/link-card"
import { toFlatMeta } from "~/features/links/link-metadata-normalization"
import { withLinkFiles } from "~/features/links/link-operations"
import { getDirectLink } from "~/features/links/media-node-interaction"
import { parseCanonicalLinkMetadataJson } from "~/features/links/storage-schemas"
import type { LinkMetadata } from "~/features/links/types"

import { readMeta, writeMeta } from "./account-schema"
import { startUsageCount } from "./library-storage"

const STORED_TEXT_LENGTH = 500_000
const FIRST_HALF_OF_CHARACTER = /[\uD800-\uDBFF]/
const FILE_TABLES = ["link_files", "link_opened", "link_mirrors"]
const STORAGE_REVISION = `2:${LINK_CARD_REVISION}`

export type LinkRow = {
  readonly id: string
  readonly url: string
  readonly title: string | null
  readonly meta_json: string
  readonly card_json: string
  readonly files_version: number | null
  readonly created_at: number
  readonly updated_at: number
  readonly expires_at: number | null
  readonly extraction_state: "queued" | "running" | "complete" | "failed"
  readonly extraction_error: string | null
  readonly extraction_attempts: number
  readonly pending_attempts: number
  readonly resume_node_id: string | null
  readonly extraction_available_at: number | null
  readonly extraction_lease_expires_at: number | null
  readonly artwork_json: string | null
  readonly cred_ciphertext: string | null
  readonly cred_nonce: string | null
  readonly cred_key_version: number | null
}

export type LinkFields = Omit<
  LinkRow,
  "meta_json" | "card_json" | "files_version"
>

const splitText = (value: string): Array<string> => {
  const parts: Array<string> = []
  let start = 0
  while (start < value.length) {
    const limit = start + STORED_TEXT_LENGTH
    const end = FIRST_HALF_OF_CHARACTER.test(value.charAt(limit - 1))
      ? limit - 1
      : limit
    parts.push(value.slice(start, end))
    start = end
  }
  return parts
}

const describeCard = (row: LinkFields, metadata: LinkMetadata): LinkCard =>
  createLinkCard({
    url: row.url,
    title: row.title ?? undefined,
    timestamp: row.created_at,
    metadata,
  })

export class LinkStorage {
  private readonly sql: SqlStorage

  constructor(sql: SqlStorage) {
    this.sql = sql
  }

  read = (id: string): LinkRow | undefined =>
    this.sql.exec<LinkRow>("SELECT * FROM links WHERE id = ?", id).toArray()[0]

  write = (row: LinkRow): void => {
    const columns = Object.keys(row)
    this.sql.exec(
      `INSERT INTO links (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})
       ON CONFLICT(id) DO UPDATE SET ${columns.map((column) => `${column} = excluded.${column}`).join(", ")}`,
      ...Object.values(row)
    )
  }

  delete = (id: string): void => {
    this.deleteFiles(id)
    this.sql.exec("DELETE FROM link_debug_logs WHERE link_id = ?", id)
    this.sql.exec("DELETE FROM links WHERE id = ?", id)
  }

  readMetadata = (row: LinkRow): LinkMetadata => {
    const metadata = parseCanonicalLinkMetadataJson(row.meta_json)
    if (row.files_version === null) {
      return metadata
    }
    return withLinkFiles(
      metadata,
      linkFilesSchema.parse(JSON.parse(this.filesResponse(row)))
    )
  }

  writeWithMetadata = (
    row: LinkFields,
    { debugLog: _debugLog, ...metadata }: LinkMetadata,
    version: number
  ): void => {
    const { extraction, playback } = metadata
    const { extractedLinks } = extraction
    const card_json = JSON.stringify(describeCard(row, metadata))
    this.deleteFiles(row.id)
    if (extractedLinks.length === 0 || getDirectLink(extractedLinks)) {
      this.write({
        ...row,
        card_json,
        files_version: null,
        meta_json: JSON.stringify(metadata),
      })
      return
    }
    const isFolderOpened = playback.openedUrls.includes(row.url)
    this.write({
      ...row,
      card_json,
      files_version: version,
      meta_json: JSON.stringify({
        ...metadata,
        extraction: { ...extraction, extractedLinks: [] },
        playback: { openedUrls: isFolderOpened ? [row.url] : [] },
      }),
    })
    for (const [part, text] of splitText(
      JSON.stringify(extractedLinks)
    ).entries()) {
      this.sql.exec(
        "INSERT INTO link_files (link_id, part, files_json) VALUES (?, ?, ?)",
        row.id,
        part,
        text
      )
    }
    for (const url of playback.openedUrls) {
      if (url !== row.url) {
        this.addOpened(row.id, url)
      }
    }
    for (const [target, mirrors] of Object.entries(
      playback.resolvedMirrors ?? {}
    )) {
      this.putMirrors(row.id, target, mirrors)
    }
  }

  addOpened = (id: string, url: string): void => {
    this.sql.exec(
      "INSERT INTO link_opened (link_id, url) VALUES (?, ?) ON CONFLICT DO NOTHING",
      id,
      url
    )
  }

  putMirrors = (
    id: string,
    target: string,
    mirrors: ReadonlyArray<ExtractedLink>
  ): void => {
    if (mirrors.length === 0) {
      this.sql.exec(
        "DELETE FROM link_mirrors WHERE link_id = ? AND target = ?",
        id,
        target
      )
      return
    }
    const expiries = mirrors.map(({ expiry }) => expiry)
    const lastsForever = expiries.includes(undefined)
    this.sql.exec(
      `INSERT INTO link_mirrors (link_id, target, mirrors_json, expires_at) VALUES (?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET mirrors_json = excluded.mirrors_json, expires_at = excluded.expires_at`,
      id,
      target,
      JSON.stringify(mirrors),
      lastsForever
        ? null
        : Math.max(...expiries.map((expiry) => Math.floor(expiry ?? 0)))
    )
  }

  dropExpiredMirrors = (id: string, now: number): void => {
    this.sql.exec(
      "DELETE FROM link_mirrors WHERE link_id = ? AND expires_at <= ?",
      id,
      now
    )
  }

  filesResponse = ({ id, files_version }: LinkRow): string => {
    const files = this.sql
      .exec<{ files_json: string }>(
        "SELECT files_json FROM link_files WHERE link_id = ? ORDER BY part",
        id
      )
      .toArray()
      .map(({ files_json }) => files_json)
      .join("")
    const opened = this.sql
      .exec<{ url: string }>(
        "SELECT url FROM link_opened WHERE link_id = ? ORDER BY rowid",
        id
      )
      .toArray()
      .map(({ url }) => url)
    const mirrors = this.sql
      .exec<{ target: string; mirrors_json: string }>(
        "SELECT target, mirrors_json FROM link_mirrors WHERE link_id = ? ORDER BY rowid",
        id
      )
      .toArray()
      .map((row) => `${JSON.stringify(row.target)}:${row.mirrors_json}`)
    return `{"id":${JSON.stringify(id)},"version":${files_version},"extractedLinks":${files},"openedUrls":${JSON.stringify(opened)},"resolvedMirrors":{${mirrors.join(",")}}}`
  }

  deleteAll = (): void => {
    for (const table of [...FILE_TABLES, "link_debug_logs", "links"]) {
      this.sql.exec(`DELETE FROM ${table}`)
    }
  }

  private deleteFiles = (id: string): void => {
    for (const table of FILE_TABLES) {
      this.sql.exec(`DELETE FROM ${table} WHERE link_id = ?`, id)
    }
  }
}

const ADDED_COLUMNS = {
  card_json: `TEXT NOT NULL DEFAULT '{"fileCount":0}'`,
  files_version: "INTEGER",
} as const

const addMissingColumns = (sql: SqlStorage): void => {
  const present = new Set(
    sql
      .exec<{ name: string }>("SELECT name FROM pragma_table_info('links')")
      .toArray()
      .map(({ name }) => name)
  )
  for (const [column, definition] of Object.entries(ADDED_COLUMNS)) {
    if (!present.has(column)) {
      sql.exec(`ALTER TABLE links ADD COLUMN ${column} ${definition}`)
    }
  }
}

const readStoredMetadata = (
  links: LinkStorage,
  row: LinkRow
): LinkMetadata | undefined => {
  try {
    return links.readMetadata(row)
  } catch {
    return undefined
  }
}

const withPageTitle = (row: LinkRow, metadata: LinkMetadata): LinkRow => {
  const { pageTitle } = toFlatMeta(metadata)
  if (!pageTitle || !hasTemporaryTitle(row.url, row.title)) {
    return row
  }
  const title = getLinkTitle(
    row.url,
    { pageTitle },
    metadata.extraction.extractedLinks
  )
  return { ...row, title, artwork_json: null }
}

const withoutArtworkMiss = (row: LinkRow): LinkRow =>
  row.artwork_json?.includes('"artworkSource":"none"')
    ? { ...row, artwork_json: null }
    : row

export const prepareLinkStorage = (storage: DurableObjectStorage): void => {
  const { sql } = storage
  if (readMeta(sql, "storage_revision") === STORAGE_REVISION) {
    return
  }
  storage.transactionSync(() => {
    addMissingColumns(sql)
    const links = new LinkStorage(sql)
    const version = Number(readMeta(sql, "data_version") ?? 1) + 1
    const ids = sql.exec<{ id: string }>("SELECT id FROM links").toArray()
    for (const { id } of ids) {
      const row = links.read(id)
      const metadata = row && readStoredMetadata(links, row)
      if (row && metadata) {
        links.writeWithMetadata(
          withoutArtworkMiss(withPageTitle(row, metadata)),
          metadata,
          version
        )
      }
    }
    startUsageCount(sql)
    sql.exec("DELETE FROM sync_log")
    writeMeta(sql, "data_version", version)
    writeMeta(sql, "storage_revision", STORAGE_REVISION)
  })
}
