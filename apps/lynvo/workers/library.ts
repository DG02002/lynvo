import { list } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import type { SavedArtwork, SavedLinkApiRecord } from "~shared/api-contracts"
import { DAY_MS } from "~shared/constants"
import { getFolderTitleFromContents } from "~shared/folder-media-identity"
import type { SavedLinkMetadataOperation } from "~shared/link-operations"
import {
  getAvailableUntitledFolderTitle,
  getLinkTitle,
  isUntitledFolder,
  UNTITLED_FOLDER_TITLE,
} from "~shared/link-title"

import {
  createLinkMetadata,
  toFlatMeta,
} from "~/features/links/link-metadata-normalization"
import {
  mergeUnique,
  removeLinkFromTree,
} from "~/features/links/link-tree-metadata"
import {
  extractedLinkSchema,
  linkDebugLogEntrySchema,
  parseCanonicalLinkMetadataJson,
} from "~/features/links/storage-schemas"
import type {
  ExtractedLink,
  LinkDebugLogEntry,
  LinkMetadata,
  MetaData,
} from "~/features/links/types"

import { readMeta, splitDebugLog, writeMeta } from "./account-schema"
import type { AccountStore, Change, Versioned } from "./account-store"
import { randomId } from "./crypto"
import type { SealedSecret } from "./crypto"
import { linkFailure, LINK_MISSING_MESSAGE } from "./failure"
import {
  isLibraryLimitError,
  isLinkTooLargeError,
  LINK_LIMIT_BYTES,
  LinkTooLargeError,
  readLibraryUsage,
} from "./library-storage"

const DEBUG_ENTRIES_PER_LINK = 20
const DEFAULT_RETENTION_DAYS = 30
const RETENTION_DELETE_BATCH = 100

export const CLAIM_LEASE_MS = 30_000
export const LIBRARY_FULL_MESSAGE =
  "Your library is full. Remove some links and try again."
const LINK_TOO_LARGE_MESSAGE = "This link holds too many files to save."

export type LinkRow = {
  readonly id: string
  readonly url: string
  readonly title: string | null
  readonly meta_json: string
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

export interface LinkClaim {
  readonly id: string
  readonly url: string
  readonly metadata: LinkMetadata
  readonly leaseExpiresAt: number
  readonly attempt: number
  readonly pendingAttempt: number
  readonly resumeNodeId?: string
  readonly credential?: SealedSecret
}

export interface SaveLinkInput {
  readonly operationId: string
  readonly url: string
  readonly title?: string
  readonly metaJson: string
  readonly queued: boolean
  readonly credential?: SealedSecret
  readonly fixture?: {
    readonly createdAt?: number
    readonly extractionFailure?: string
  }
}

export interface SettledExtraction {
  readonly meta?: MetaData
  readonly extractedLinks: Array<ExtractedLink>
  readonly resolvedMirrors?: Readonly<Record<string, Array<ExtractedLink>>>
}

const extractedLinksSchema = list(extractedLinkSchema)

const readInput = <Value>(parse: () => Value): Value => {
  try {
    return parse()
  } catch {
    throw linkFailure(400, "Send valid link details.")
  }
}

const parseExtractedLinks = (value: string): Array<ExtractedLink> => {
  const links = readInput(() => extractedLinksSchema.parse(JSON.parse(value)))
  return [...links]
}

const pruneExpiredMirrors = (
  mirrors: Readonly<Record<string, ReadonlyArray<ExtractedLink>>>,
  now: number
): Record<string, Array<ExtractedLink>> => {
  const fresh: Record<string, Array<ExtractedLink>> = {}
  for (const [target, links] of Object.entries(mirrors)) {
    const playable = links.filter(
      (link) => link.expiry === undefined || link.expiry > now
    )
    if (playable.length > 0) {
      fresh[target] = playable
    }
  }
  return fresh
}

const replaceExtraction = (
  metadata: LinkMetadata,
  operation: Extract<SavedLinkMetadataOperation, { kind: "replaceExtraction" }>
): void => {
  const currentJson = JSON.stringify(metadata.extraction.extractedLinks)
  const isRepeat = currentJson === operation.extractedLinksJson
  if (currentJson !== operation.expectedExtractionJson && !isRepeat) {
    throw linkFailure(409, "Saved link extraction changed; refresh and retry")
  }
  metadata.extraction.extractedLinks = parseExtractedLinks(
    operation.extractedLinksJson
  )
  if (operation.selectionFinalized) {
    metadata.extraction.selectionFinalized = true
  }
  metadata.playback.resolvedMirrors = {}
}

export const applyMetadataOperation = (
  metadata: LinkMetadata,
  operation: SavedLinkMetadataOperation,
  now: number
): LinkMetadata => {
  switch (operation.kind) {
    case "markOpened":
      metadata.playback.openedUrls = mergeUnique(metadata.playback.openedUrls, [
        operation.linkUrl,
      ])
      return metadata
    case "setArtwork":
      metadata.artwork = {
        providerId: operation.providerId,
        title: operation.title,
        year: operation.year,
        mediaKind: operation.mediaKind,
      }
      return metadata
    case "cacheMirrors":
      metadata.playback.resolvedMirrors = pruneExpiredMirrors(
        {
          ...metadata.playback.resolvedMirrors,
          [operation.lazyItemUrl]: parseExtractedLinks(operation.mirrorsJson),
        },
        now
      )
      return metadata
    case "removeExtractedLink":
      metadata.extraction.extractedLinks = removeLinkFromTree(
        metadata.extraction.extractedLinks,
        operation.linkKey
      )
      metadata.playback.openedUrls = metadata.playback.openedUrls.filter(
        (url) => url !== operation.linkUrl
      )
      return metadata
    case "replaceExtraction":
      replaceExtraction(metadata, operation)
      return metadata
    default:
      return metadata
  }
}

const toRecord = (row: LinkRow): SavedLinkApiRecord => ({
  id: row.id,
  url: row.url,
  title: row.title,
  metaJson: row.meta_json,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  extractionState: row.extraction_state,
  extractionError: row.extraction_error,
  // SAFETY: only setResolvedArtwork writes artwork_json, and it takes a SavedArtwork.
  artwork: row.artwork_json
    ? (JSON.parse(row.artwork_json) as SavedArtwork)
    : undefined,
})

const toClaim = (row: LinkRow): LinkClaim => ({
  id: row.id,
  url: row.url,
  metadata: parseCanonicalLinkMetadataJson(row.meta_json),
  leaseExpiresAt: row.extraction_lease_expires_at ?? 0,
  attempt: row.extraction_attempts,
  pendingAttempt: row.pending_attempts,
  resumeNodeId: row.resume_node_id ?? undefined,
  credential:
    row.cred_ciphertext && row.cred_nonce && row.cred_key_version !== null
      ? {
          ciphertext: row.cred_ciphertext,
          nonce: row.cred_nonce,
          keyVersion: row.cred_key_version,
        }
      : undefined,
})

const linkBytes = (row: LinkRow): number => {
  const encoder = new TextEncoder()
  return [row.url, row.title ?? "", row.meta_json, row.artwork_json ?? ""]
    .map((value) => encoder.encode(value).byteLength)
    .reduce((total, bytes) => total + bytes, 0)
}

export class Library {
  private readonly store: AccountStore

  constructor(store: AccountStore) {
    this.store = store
  }

  list = (): Array<SavedLinkApiRecord> =>
    this.store.sql
      .exec<LinkRow>(
        "SELECT * FROM links WHERE expires_at > ? ORDER BY created_at DESC, id",
        this.store.now()
      )
      .toArray()
      .map(toRecord)

  read = (id: string): LinkRow | undefined =>
    this.store.sql
      .exec<LinkRow>("SELECT * FROM links WHERE id = ?", id)
      .toArray()[0]

  metadata = (row: LinkRow): LinkMetadata =>
    parseCanonicalLinkMetadataJson(row.meta_json)

  debugLog = (id: string): Array<LinkDebugLogEntry> =>
    this.store.sql
      .exec<{ entry_json: string }>(
        "SELECT entry_json FROM link_debug_logs WHERE link_id = ? ORDER BY seq",
        id
      )
      .toArray()
      .map((row) => linkDebugLogEntrySchema.parse(JSON.parse(row.entry_json)))

  retentionDays = (): number =>
    Number(
      readMeta(this.store.sql, "storage_retention_days") ??
        DEFAULT_RETENTION_DAYS
    )

  save = (
    input: SaveLinkInput
  ): Versioned<{ id: string }> & {
    readonly replayed: boolean
    readonly claimedId?: string
  } => {
    let claimedId: string | undefined
    const outcome = this.store.mutateOnce(input.operationId, () => {
      const [existing] = this.store.sql
        .exec<LinkRow>("SELECT * FROM links WHERE url = ?", input.url)
        .toArray()
      const row = this.nextSavedRow(input, existing)
      if (input.queued && existing?.extraction_state !== "running") {
        claimedId = row.id
      }
      this.write(row, existing)
      this.appendDebugEntries(
        row.id,
        splitDebugLog(input.metaJson).entries,
        input.fixture?.createdAt ?? row.updated_at
      )
      return this.changed(row.id, { id: row.id })
    })
    return Object.assign(outcome, { claimedId })
  }

  replaceMeta = (operationId: string, id: string, metaJson: string) =>
    this.store.mutateOnce(operationId, () => {
      const row = this.require(id)
      const { metaJson: storedJson } = splitDebugLog(metaJson)
      const metadata = readInput(() =>
        parseCanonicalLinkMetadataJson(storedJson)
      )
      this.write(
        {
          ...row,
          meta_json: JSON.stringify(metadata),
          updated_at: this.store.now(),
        },
        row
      )
      return this.changed(id, { success: true })
    })

  applyOperation = (
    operationId: string,
    id: string,
    operation: SavedLinkMetadataOperation
  ) =>
    this.store.mutateOnce(operationId, () => {
      const row = this.require(id)
      const now = this.store.now()
      if ("debugLogEntryJson" in operation && operation.debugLogEntryJson) {
        const { debugLogEntryJson } = operation
        const entry = readInput(() =>
          linkDebugLogEntrySchema.parse(JSON.parse(debugLogEntryJson))
        )
        this.appendDebugEntries(id, [JSON.stringify(entry)], now)
      }
      if (operation.kind === "appendDebugLog") {
        return { result: { success: true } }
      }
      const metadata = applyMetadataOperation(
        parseCanonicalLinkMetadataJson(row.meta_json),
        operation,
        now
      )
      this.write(
        {
          ...row,
          meta_json: JSON.stringify(metadata),
          updated_at: now,
          ...(operation.kind === "setArtwork" && { artwork_json: null }),
          ...(operation.kind === "markOpened" && { opened_at: now }),
          ...(operation.kind === "replaceExtraction" && {
            extraction_state: "complete" as const,
            extraction_error: null,
            extraction_available_at: null,
            extraction_lease_expires_at: null,
            resume_node_id: null,
          }),
        },
        row
      )
      return this.changed(id, { success: true })
    })

  remove = (operationId: string, ids: ReadonlyArray<string>) =>
    this.store.mutateOnce(operationId, () => {
      const removed = ids.filter((id) => this.delete(id))
      return removed.length > 0
        ? {
            op: { kind: "links", upsert: [], remove: removed },
            result: { deletedLinks: removed.length },
          }
        : { result: { deletedLinks: 0 } }
    })

  clear = (operationId: string) =>
    this.store.mutateOnce(operationId, () => {
      const { links } = readLibraryUsage(this.store.sql)
      this.store.sql.exec("DELETE FROM link_debug_logs")
      this.store.sql.exec("DELETE FROM links")
      return links > 0
        ? { op: { kind: "clear" }, result: { deletedLinks: links } }
        : { result: { deletedLinks: 0 } }
    })

  countExpiredAt = (days: number): number =>
    this.store.sql
      .exec<{ total: number }>(
        "SELECT count(*) AS total FROM links WHERE created_at < ?",
        this.store.now() - days * DAY_MS
      )
      .one().total

  setRetention = (days: number, shouldDelete: boolean) =>
    this.store.mutate(() => {
      const { sql } = this.store
      writeMeta(sql, "storage_retention_days", days)
      sql.exec("UPDATE links SET expires_at = created_at + ?", days * DAY_MS)
      const expired = shouldDelete
        ? this.expiredIds(-1).filter((id) => this.delete(id))
        : []
      return {
        op:
          expired.length > 0
            ? { kind: "resync" as const }
            : { kind: "settings" as const, scope: "storage" as const },
        result: { deletedLinks: expired.length },
      }
    })

  deleteExpired = (): void => {
    this.store.mutate(() => {
      const removed = this.expiredIds(RETENTION_DELETE_BATCH).filter((id) =>
        this.delete(id)
      )
      return removed.length > 0
        ? {
            op: { kind: "links", upsert: [], remove: removed },
            result: undefined,
          }
        : { result: undefined }
    })
  }

  claimFor = (id: string): LinkClaim | undefined => {
    const row = this.read(id)
    return row?.extraction_state === "running" ? toClaim(row) : undefined
  }

  claimDue = (limit: number): Array<LinkClaim> => {
    const now = this.store.now()
    const due = this.store.sql
      .exec<{ id: string }>(
        `SELECT id FROM links
         WHERE (extraction_state = 'queued' AND coalesce(extraction_available_at, 0) <= ?1)
            OR (extraction_state = 'running' AND coalesce(extraction_lease_expires_at, 0) <= ?1)
         ORDER BY created_at LIMIT ?2`,
        now,
        limit
      )
      .toArray()
    if (due.length === 0) {
      return []
    }
    return this.store.mutate(() => {
      for (const { id } of due) {
        this.store.sql.exec(
          `UPDATE links SET extraction_state = 'running', extraction_attempts = extraction_attempts + 1,
             extraction_available_at = NULL, extraction_lease_expires_at = ? WHERE id = ?`,
          now + CLAIM_LEASE_MS,
          id
        )
      }
      const rows = due.map(({ id }) => this.require(id))
      return {
        op: { kind: "links", upsert: rows.map(toRecord), remove: [] },
        result: rows.map(toClaim),
      }
    }).result
  }

  defer = (
    claim: LinkClaim,
    input: {
      readonly resumeNodeId?: string
      readonly delayMs: number
      readonly entry: LinkDebugLogEntry
    }
  ): boolean =>
    this.settle(claim, input.entry, (row) => ({
      ...row,
      extraction_state: "queued",
      extraction_attempts: 0,
      pending_attempts: row.pending_attempts + 1,
      resume_node_id: input.resumeNodeId ?? row.resume_node_id,
      extraction_available_at: this.store.now() + input.delayMs,
      extraction_lease_expires_at: null,
    }))

  complete = (
    claim: LinkClaim,
    extraction: SettledExtraction,
    entry: LinkDebugLogEntry
  ): boolean => {
    try {
      return this.settle(claim, entry, (row) =>
        this.completedRow(row, extraction)
      )
    } catch (error) {
      if (isLibraryLimitError(error)) {
        return this.fail(claim, {
          message: LIBRARY_FULL_MESSAGE,
          entry: { ...entry, outcome: "failed", errorCode: "LIBRARY_FULL" },
        })
      }
      if (isLinkTooLargeError(error)) {
        return this.fail(claim, {
          message: LINK_TOO_LARGE_MESSAGE,
          entry: { ...entry, outcome: "failed", errorCode: "LINK_TOO_LARGE" },
        })
      }
      throw error
    }
  }

  fail = (
    claim: LinkClaim,
    {
      message,
      entry,
      meta,
    }: {
      readonly message: string
      readonly entry: LinkDebugLogEntry
      readonly meta?: MetaData
    }
  ): boolean =>
    this.settle(claim, entry, (row) => {
      const metadata = parseCanonicalLinkMetadataJson(row.meta_json)
      return {
        ...this.settledRow(row),
        meta_json: JSON.stringify(
          meta
            ? {
                ...metadata,
                source: {
                  ...metadata.source,
                  ...Object.fromEntries(
                    Object.entries(meta).filter(
                      ([, value]) => value !== undefined
                    )
                  ),
                },
              }
            : metadata
        ),
        extraction_state: "failed",
        extraction_error: message,
      }
    })

  cacheResolvedMirrors = (
    id: string,
    target: string,
    mirrors: Array<ExtractedLink>
  ): void => {
    if (this.read(id) !== undefined) {
      this.applyOperation(randomId(), id, {
        kind: "cacheMirrors",
        lazyItemUrl: target,
        mirrorsJson: JSON.stringify(mirrors),
      })
    }
  }

  setResolvedArtwork = (id: string, artwork: SavedArtwork): void => {
    const artworkJson = JSON.stringify(artwork)
    const row = this.read(id)
    if (!row || row.artwork_json === artworkJson) {
      return
    }
    this.store.mutate(() => {
      this.write({ ...row, artwork_json: artworkJson }, row)
      return this.changed(id, undefined)
    })
  }

  nextDeadline = (): number | null =>
    this.store.sql
      .exec<{ due: number | null }>(
        `SELECT min(due) AS due FROM (
           SELECT min(coalesce(extraction_available_at, 0)) AS due FROM links WHERE extraction_state = 'queued'
           UNION ALL SELECT min(coalesce(extraction_lease_expires_at, 0)) FROM links WHERE extraction_state = 'running'
           UNION ALL SELECT min(expires_at) FROM links
         )`
      )
      .one().due

  private require = (id: string): LinkRow => {
    const row = this.read(id)
    if (!row) {
      throw linkFailure(404, LINK_MISSING_MESSAGE)
    }
    return row
  }

  private changed = <Result>(id: string, result: Result): Change<Result> => ({
    op: { kind: "links", upsert: [toRecord(this.require(id))], remove: [] },
    result,
  })

  private delete = (id: string): boolean => {
    const row = this.read(id)
    if (!row) {
      return false
    }
    this.store.sql.exec("DELETE FROM link_debug_logs WHERE link_id = ?", id)
    this.store.sql.exec("DELETE FROM links WHERE id = ?", id)
    return true
  }

  private expiredIds = (limit: number): Array<string> =>
    this.store.sql
      .exec<{ id: string }>(
        "SELECT id FROM links WHERE expires_at <= ? ORDER BY expires_at LIMIT ?",
        this.store.now(),
        limit
      )
      .toArray()
      .map((row) => row.id)

  private nextSavedRow = (
    input: SaveLinkInput,
    existing: LinkRow | undefined
  ): LinkRow => {
    const now = this.store.now()
    const metadata = readInput(() =>
      parseCanonicalLinkMetadataJson(splitDebugLog(input.metaJson).metaJson)
    )
    if (existing && !metadata.artwork) {
      const { artwork } = parseCanonicalLinkMetadataJson(existing.meta_json)
      if (artwork) {
        metadata.artwork = artwork
      }
    }
    const createdAt = input.fixture?.createdAt ?? now
    const base: LinkRow = {
      id: existing?.id ?? randomId(),
      url: input.url,
      title: this.savedTitle(input, existing, metadata),
      meta_json: JSON.stringify(metadata),
      created_at: createdAt,
      updated_at: now,
      expires_at: createdAt + this.retentionDays() * DAY_MS,
      extraction_state: "complete",
      extraction_error: null,
      extraction_attempts: 0,
      pending_attempts: 0,
      resume_node_id: null,
      extraction_available_at: null,
      extraction_lease_expires_at: null,
      artwork_json: existing?.artwork_json ?? null,
      cred_ciphertext: input.credential?.ciphertext ?? null,
      cred_nonce: input.credential?.nonce ?? null,
      cred_key_version: input.credential?.keyVersion ?? null,
    }
    if (input.fixture?.extractionFailure) {
      return {
        ...base,
        extraction_state: "failed",
        extraction_error: input.fixture.extractionFailure,
        extraction_attempts: 1,
      }
    }
    if (!input.queued) {
      return base
    }
    if (existing?.extraction_state === "running") {
      return {
        ...existing,
        title: base.title,
        meta_json: base.meta_json,
        created_at: base.created_at,
        expires_at: base.expires_at,
        updated_at: now,
        ...(input.credential && {
          cred_ciphertext: base.cred_ciphertext,
          cred_nonce: base.cred_nonce,
          cred_key_version: base.cred_key_version,
        }),
      }
    }
    return {
      ...base,
      extraction_state: "running",
      extraction_attempts: 1,
      extraction_lease_expires_at: now + CLAIM_LEASE_MS,
    }
  }

  private savedTitle = (
    input: SaveLinkInput,
    existing: LinkRow | undefined,
    metadata: LinkMetadata
  ): string | null => {
    const { extractedLinks } = metadata.extraction
    if (isUntitledFolder(input.url, toFlatMeta(metadata), extractedLinks)) {
      return this.untitledFolderTitle(existing?.id, extractedLinks)
    }
    return input.title ?? existing?.title ?? null
  }

  private untitledFolderTitle = (
    ownId: string | undefined,
    extractedLinks: ReadonlyArray<ExtractedLink>
  ): string => {
    const contentsTitle = getFolderTitleFromContents(extractedLinks)
    if (contentsTitle) {
      return contentsTitle
    }
    const taken = this.store.sql
      .exec<{ title: string }>(
        "SELECT title FROM links WHERE id IS NOT ? AND (title = ? OR title LIKE ?)",
        ownId ?? null,
        UNTITLED_FOLDER_TITLE,
        `${UNTITLED_FOLDER_TITLE} (%)`
      )
      .toArray()
    return getAvailableUntitledFolderTitle(
      new Set(taken.map((row) => row.title))
    )
  }

  private completedRow = (
    row: LinkRow,
    extraction: SettledExtraction
  ): LinkRow => {
    const metadata = createLinkMetadata({
      meta: extraction.meta,
      extractedLinks: extraction.extractedLinks,
      previous: parseCanonicalLinkMetadataJson(row.meta_json),
    })
    if (extraction.resolvedMirrors) {
      metadata.playback.resolvedMirrors = pruneExpiredMirrors(
        {
          ...metadata.playback.resolvedMirrors,
          ...extraction.resolvedMirrors,
        },
        this.store.now()
      )
    }
    const flatMeta = toFlatMeta(metadata)
    const { extractedLinks } = metadata.extraction
    return {
      ...this.settledRow(row),
      title: isUntitledFolder(row.url, flatMeta, extractedLinks)
        ? this.untitledFolderTitle(row.id, extractedLinks)
        : getLinkTitle(row.url, flatMeta, extractedLinks),
      meta_json: JSON.stringify(metadata),
      extraction_state: "complete",
      extraction_error: null,
    }
  }

  private settledRow = (row: LinkRow): LinkRow => ({
    ...row,
    resume_node_id: null,
    extraction_available_at: null,
    extraction_lease_expires_at: null,
    cred_ciphertext: null,
    cred_nonce: null,
    cred_key_version: null,
  })

  private settle = (
    claim: LinkClaim,
    entry: LinkDebugLogEntry,
    next: (row: LinkRow) => LinkRow
  ): boolean =>
    this.store.mutate(() => {
      const row = this.read(claim.id)
      if (!row || !this.isHeldBy(row, claim)) {
        return { result: false }
      }
      const now = this.store.now()
      this.write({ ...next(row), updated_at: now }, row)
      this.appendDebugEntries(claim.id, [JSON.stringify(entry)], now)
      return this.changed<boolean>(claim.id, true)
    }).result

  showFirstPages = (
    claim: LinkClaim,
    extractedLinks: Array<ExtractedLink>
  ): void => {
    try {
      this.store.mutate(() => {
        const row = this.read(claim.id)
        if (!row || !this.isHeldBy(row, claim)) {
          return { result: undefined }
        }
        const metadata = createLinkMetadata({
          extractedLinks,
          previous: parseCanonicalLinkMetadataJson(row.meta_json),
        })
        this.write({ ...row, meta_json: JSON.stringify(metadata) }, row)
        return this.changed(claim.id, undefined)
      })
    } catch (error) {
      if (!isLibraryLimitError(error) && !isLinkTooLargeError(error)) {
        throw error
      }
    }
  }

  private isHeldBy = (row: LinkRow, claim: LinkClaim): boolean =>
    row.extraction_state === "running" &&
    row.extraction_lease_expires_at === claim.leaseExpiresAt &&
    row.extraction_attempts === claim.attempt

  private write = (row: LinkRow, previous: LinkRow | undefined): void => {
    const size = linkBytes(row)
    if (size > LINK_LIMIT_BYTES && (!previous || size > linkBytes(previous))) {
      throw new LinkTooLargeError(size)
    }
    const columns = Object.keys(row)
    const values = Object.values(row)
    this.store.sql.exec(
      `INSERT INTO links (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})
       ON CONFLICT(id) DO UPDATE SET ${columns.map((column) => `${column} = excluded.${column}`).join(", ")}`,
      ...values
    )
  }

  private appendDebugEntries = (
    linkId: string,
    entries: ReadonlyArray<string>,
    at: number
  ): void => {
    for (const entry of entries.slice(-DEBUG_ENTRIES_PER_LINK)) {
      this.store.sql.exec(
        "INSERT INTO link_debug_logs (link_id, entry_json, created_at) VALUES (?, ?, ?)",
        linkId,
        entry,
        at
      )
    }
    if (entries.length > 0) {
      this.store.sql.exec(
        `DELETE FROM link_debug_logs WHERE link_id = ?1 AND seq NOT IN (
           SELECT seq FROM link_debug_logs WHERE link_id = ?1 ORDER BY seq DESC LIMIT ${DEBUG_ENTRIES_PER_LINK}
         )`,
        linkId
      )
    }
  }
}
