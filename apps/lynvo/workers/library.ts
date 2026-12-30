import type {
  LinkCard,
  SavedArtwork,
  SavedLinkApiRecord,
} from "~shared/api-contracts"
import { DAY_MS } from "~shared/constants"
import { getFolderTitleFromContents } from "~shared/folder-media-identity"
import { linkDebugLogEntrySchema } from "~shared/link-debug-log"
import type { LinkOperation } from "~shared/link-operations"
import {
  getAvailableUntitledFolderTitle,
  getLinkTitle,
  isUntitledFolder,
  UNTITLED_FOLDER_TITLE,
} from "~shared/link-title"
import type { SyncOp } from "~shared/realtime-messages"

import {
  createLinkMetadata,
  toFlatMeta,
} from "~/features/links/link-metadata-normalization"
import {
  applyLinkOperation,
  pruneExpiredMirrors,
} from "~/features/links/link-operations"
import { parseCanonicalLinkMetadataJson } from "~/features/links/storage-schemas"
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
  PLAYBACK_HEADROOM_BYTES,
  readLibraryUsage,
} from "./library-storage"
import { LinkStorage } from "./link-storage"
import type { LinkFields, LinkRow } from "./link-storage"

const DEBUG_ENTRIES_PER_LINK = 20
const DEFAULT_RETENTION_DAYS = 30
const RETENTION_DELETE_BATCH = 100

const CLAIM_LEASE_MS = 150_000
const LIBRARY_FULL_MESSAGE =
  "Your library is full. Remove some links and try again."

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
  readonly isIncomplete?: boolean
  readonly resolvedMirrors?: Readonly<Record<string, Array<ExtractedLink>>>
}

const readInput = <Value>(parse: () => Value): Value => {
  try {
    return parse()
  } catch {
    throw linkFailure(400, "Send valid link details.")
  }
}

interface SettledLink {
  readonly row: LinkRow
  readonly metadata?: LinkMetadata
}

type FileChange = Extract<SyncOp, { kind: "links" }>["fileChange"]

const withoutUndefined = (meta: MetaData | undefined): MetaData =>
  Object.fromEntries(
    Object.entries(meta ?? {}).filter(([, value]) => value !== undefined)
  )

export const readSavedArtwork = (row: LinkRow): SavedArtwork | undefined =>
  row.artwork_json ? (JSON.parse(row.artwork_json) as SavedArtwork) : undefined

const toRecord = (row: LinkRow): SavedLinkApiRecord => ({
  id: row.id,
  url: row.url,
  title: row.title,
  metaJson: row.meta_json,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  extractionState: row.extraction_state,
  extractionError: row.extraction_error,
  artwork: readSavedArtwork(row),
  card: JSON.parse(row.card_json) as LinkCard,
  filesVersion: row.files_version ?? undefined,
})

const ARTWORK_FILL_LIMIT = 40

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

export class Library {
  private readonly store: AccountStore
  private readonly links: LinkStorage

  constructor(store: AccountStore) {
    this.store = store
    this.links = new LinkStorage(store.sql)
  }

  list = (): Array<SavedLinkApiRecord> =>
    this.store.sql
      .exec<LinkRow>(
        "SELECT * FROM links WHERE expires_at > ? ORDER BY created_at DESC, id",
        this.store.now()
      )
      .toArray()
      .map(toRecord)

  read = (id: string): LinkRow | undefined => this.links.read(id)

  metadata = (row: LinkRow): LinkMetadata => this.links.readMetadata(row)

  filesResponse = (ids: ReadonlyArray<string>): string => {
    const files = ids.flatMap((id) => {
      const row = this.links.read(id)
      return row && row.files_version !== null
        ? [this.links.filesResponse(row)]
        : []
    })
    return `{"files":[${files.join(",")}]}`
  }

  debugLog = (id: string): Array<LinkDebugLogEntry> =>
    this.store.sql
      .exec<{ entry_json: string }>(
        "SELECT entry_json FROM link_debug_logs WHERE link_id = ? ORDER BY seq",
        id
      )
      .toArray()
      .map((row) => linkDebugLogEntrySchema.parse(JSON.parse(row.entry_json)))

  recordAttempt = (id: string, entry: LinkDebugLogEntry): void => {
    if (this.read(id)) {
      this.appendDebugEntries(id, [JSON.stringify(entry)], this.store.now())
    }
  }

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
      const metadata = this.savedMetadata(input, existing)
      const row = this.nextSavedLink(input, existing, metadata)
      if (input.queued && existing?.extraction_state !== "running") {
        claimedId = row.id
      }
      this.write(row, metadata)
      this.appendDebugEntries(
        row.id,
        splitDebugLog(input.metaJson).entries,
        input.fixture?.createdAt ?? row.updated_at
      )
      return this.changed(row.id, { id: row.id })
    })
    return Object.assign(outcome, { claimedId })
  }

  applyOperation = (
    operationId: string,
    id: string,
    operation: LinkOperation
  ) => {
    const isPlayback =
      operation.kind === "markOpened" || operation.kind === "cacheMirrors"
    return this.store.mutateOnce(
      operationId,
      () => {
        const row = this.require(id)
        const now = this.store.now()
        this.changeLink({ ...row, updated_at: now }, operation)
        return this.changed(
          id,
          { success: true },
          row.files_version === null || operation.kind === "setArtwork"
            ? undefined
            : { id, fromVersion: row.files_version, operation }
        )
      },
      isPlayback ? PLAYBACK_HEADROOM_BYTES : 0
    )
  }

  private changeLink = (row: LinkRow, operation: LinkOperation): void => {
    const now = this.store.now()
    const isFolder = row.files_version !== null
    if (operation.kind === "setArtwork") {
      const metadata = parseCanonicalLinkMetadataJson(row.meta_json)
      this.links.write({
        ...row,
        artwork_json: null,
        meta_json: JSON.stringify(applyLinkOperation(metadata, operation, now)),
      })
      return
    }
    if (
      isFolder &&
      operation.kind === "markOpened" &&
      operation.linkUrl !== row.url
    ) {
      this.links.addOpened(row.id, operation.linkUrl)
      this.links.write({ ...row, files_version: this.nextVersion() })
      return
    }
    if (isFolder && operation.kind === "cacheMirrors") {
      this.links.dropExpiredMirrors(row.id, now)
      this.links.putMirrors(row.id, operation.lazyItemUrl, operation.mirrors)
      this.links.write({ ...row, files_version: this.nextVersion() })
      return
    }
    this.write(
      operation.kind === "replaceExtraction"
        ? {
            ...row,
            extraction_state: "complete",
            extraction_error: null,
            extraction_available_at: null,
            extraction_lease_expires_at: null,
            resume_node_id: null,
          }
        : row,
      applyLinkOperation(this.metadata(row), operation, now)
    )
  }

  private nextVersion = (): number => this.store.readVersion() + 1

  private write = (row: LinkFields, metadata: LinkMetadata): void =>
    this.links.writeWithMetadata(row, metadata, this.nextVersion())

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
      this.links.deleteAll()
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
      row: {
        ...row,
        extraction_state: "queued",
        extraction_attempts: 0,
        pending_attempts: row.pending_attempts + 1,
        resume_node_id: input.resumeNodeId ?? row.resume_node_id,
        extraction_available_at: this.store.now() + input.delayMs,
        extraction_lease_expires_at: null,
      },
    }))

  complete = (
    claim: LinkClaim,
    extraction: SettledExtraction,
    entry: LinkDebugLogEntry
  ): boolean => {
    try {
      return this.settle(claim, entry, (row) =>
        this.completedLink(row, extraction)
      )
    } catch (error) {
      if (isLibraryLimitError(error)) {
        return this.fail(claim, {
          message: LIBRARY_FULL_MESSAGE,
          entry: { ...entry, outcome: "failed", errorCode: "LIBRARY_FULL" },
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
        row: {
          ...this.settledRow(row),
          meta_json: JSON.stringify({
            ...metadata,
            source: { ...metadata.source, ...withoutUndefined(meta) },
          }),
          extraction_state: "failed",
          extraction_error: message,
        },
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
        mirrors,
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
      this.links.write({ ...row, artwork_json: artworkJson })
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

  private changed = <Result>(
    id: string,
    result: Result,
    fileChange?: FileChange
  ): Change<Result> => ({
    op: {
      kind: "links",
      upsert: [toRecord(this.require(id))],
      remove: [],
      fileChange,
    },
    result,
  })

  private delete = (id: string): boolean => {
    if (!this.read(id)) {
      return false
    }
    this.links.delete(id)
    return true
  }

  idsWithoutArtwork = (): Array<string> =>
    this.store.sql
      .exec<{ id: string }>(
        "SELECT id FROM links WHERE artwork_json IS NULL AND extraction_state = 'complete' ORDER BY created_at DESC LIMIT ?",
        ARTWORK_FILL_LIMIT
      )
      .toArray()
      .map((row) => row.id)

  private expiredIds = (limit: number): Array<string> =>
    this.store.sql
      .exec<{ id: string }>(
        "SELECT id FROM links WHERE expires_at <= ? ORDER BY expires_at LIMIT ?",
        this.store.now(),
        limit
      )
      .toArray()
      .map((row) => row.id)

  private savedMetadata = (
    input: SaveLinkInput,
    existing: LinkRow | undefined
  ): LinkMetadata => {
    const metadata = readInput(() =>
      parseCanonicalLinkMetadataJson(splitDebugLog(input.metaJson).metaJson)
    )
    const artwork =
      metadata.artwork ??
      (existing && parseCanonicalLinkMetadataJson(existing.meta_json).artwork)
    return artwork ? { ...metadata, artwork } : metadata
  }

  private nextSavedLink = (
    input: SaveLinkInput,
    existing: LinkRow | undefined,
    metadata: LinkMetadata
  ): LinkFields => {
    const now = this.store.now()
    const createdAt = input.fixture?.createdAt ?? now
    const base: LinkFields = {
      id: existing?.id ?? randomId(),
      url: input.url,
      title: this.savedTitle(input, existing, metadata),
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

  private completedLink = (
    row: LinkRow,
    extraction: SettledExtraction
  ): SettledLink => {
    const metadata = createLinkMetadata({
      meta: extraction.meta,
      extractedLinks: extraction.extractedLinks,
      isIncomplete: extraction.isIncomplete,
      previous: this.metadata(row),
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
      metadata,
      row: {
        ...this.settledRow(row),
        title: isUntitledFolder(row.url, flatMeta, extractedLinks)
          ? this.untitledFolderTitle(row.id, extractedLinks)
          : getLinkTitle(row.url, flatMeta, extractedLinks),
        extraction_state: "complete",
        extraction_error: null,
      },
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
    next: (row: LinkRow) => SettledLink
  ): boolean =>
    this.store.mutate(() => {
      const row = this.read(claim.id)
      if (!row || !this.isHeldBy(row, claim)) {
        return { result: false }
      }
      const now = this.store.now()
      const { row: settledRow, metadata } = next(row)
      const updated = { ...settledRow, updated_at: now }
      if (metadata) {
        this.write(updated, metadata)
      } else {
        this.links.write(updated)
      }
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
          previous: this.metadata(row),
        })
        this.write(row, metadata)
        return this.changed(claim.id, undefined)
      })
    } catch (error) {
      if (!isLibraryLimitError(error)) {
        throw error
      }
    }
  }

  private isHeldBy = (row: LinkRow, claim: LinkClaim): boolean =>
    row.extraction_state === "running" &&
    row.extraction_lease_expires_at === claim.leaseExpiresAt &&
    row.extraction_attempts === claim.attempt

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
