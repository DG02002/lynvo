import { Schema } from "effect"
import { appendLinkDebugLog } from "~shared/link-debug-log"

import { toFlatMeta } from "~/features/links/link-metadata-normalization"
import {
  mergeUnique,
  removeLinkFromTree,
} from "~/features/links/link-tree-metadata"
import {
  extractedLinkSchema,
  linkDebugLogEntrySchema,
  parseCanonicalLinkMetadataJson,
} from "~/features/links/storage-schemas"
import type { ExtractedLink, LinkMetadata } from "~/features/links/types"

import type { DeleteSavedLinksByIdsResponse } from "../../shared/api-contracts"
import { isUntitledFolder } from "../../shared/link-title"
import {
  DAY_MS,
  DEFAULT_RETENTION_DAYS,
  LINK_RETENTION_BATCH_SIZE,
  LINKS_MAX_COUNT,
  RETENTION_SWEEP_MAX_BATCHES_PER_RUN,
  SAVED_LINK_COMMAND_OPERATION_CLEANUP_BATCH_SIZE,
  SAVED_LINK_OPTIMISTIC_RETRY_ATTEMPTS,
} from "../constants"
import {
  CHANGED_ROWS_GUARD,
  executeOwnedWrite,
  executeOwnedWriteBatch,
  getDataVersion,
} from "./data-version"
import type { OwnedWriteGuard, OwnedWriteResult } from "./data-version"
import { LinkNotFoundError } from "./errors"
import { createOpaqueId } from "./ids"
import type { LinkRow } from "./rows"
import {
  createConditionalDeleteSavedLinkExtractionCredentialStatement,
  createUpsertSavedLinkExtractionCredentialStatement,
} from "./saved-link-extraction-credentials"
import type {
  SavedLinkExtractionCredentialLinkState,
  SavedLinkExtractionCredentialWrite,
} from "./saved-link-extraction-credentials"
import { savedLinkMetaAppliedConditions } from "./saved-link-meta-applied"
import {
  completeSavedLinkOperationIfNoSavedLinks,
  createSavedLinkDeleteClaimStatement,
  createSavedLinkDeleteCompletionStatement,
  createSavedLinkDeleteGuard,
  createSavedLinkDeleteLedgerCondition,
  createReservedSavedLinkOperationLinkStatement,
  createSavedLinkOperationCompletionStatement,
  createNullableColumnEqualityCondition,
  findCompletedSavedLinkOperation,
  releaseReservedSavedLinkCommandOperation,
  requireOwnedSavedLink,
  reserveSavedLinkCommandOperation,
  SAVED_LINK_COLUMNS,
} from "./saved-link-storage"
import type {
  CompletedSavedLinkOperation,
  SavedLinkCommandOperationKey,
} from "./saved-link-storage"
import { resolveUntitledFolderTitle } from "./saved-link-title"
import {
  assertLinkSize,
  applyStorageMutation,
  byteLength,
  createClearSavedLinksLedgerStatement,
  ensureStorageLedger,
} from "./storage-ledger"
import type { StorageLedgerPreparation } from "./storage-ledger"

export interface SavedLinkRecord {
  id: string
  url: string
  title: string | null
  metaJson: string
  openedAt: number | null
  createdAt: number
  updatedAt: number
  expiresAt: number | null
  extractionState: "queued" | "running" | "complete" | "failed"
  extractionError: string | null
}

const mapLinkRow = (row: LinkRow): SavedLinkRecord => ({
  id: row.id,
  url: row.url,
  title: row.title,
  metaJson: row.meta_json,
  openedAt: row.opened_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  expiresAt: row.expires_at,
  extractionState: row.extraction_state,
  extractionError: row.extraction_error,
})

type SavedLinkMetadataOperation =
  | { kind: "markOpened"; linkUrl: string }
  | { kind: "cacheMirrors"; lazyItemUrl: string; mirrorsJson: string }
  | { kind: "removeExtractedLink"; linkKey: string; linkUrl: string }
  | {
      kind: "replaceExtraction"
      expectedExtractionJson: string
      extractedLinksJson: string
      debugLogEntryJson?: string
      selectionFinalized?: boolean
    }
  | { kind: "appendDebugLog"; debugLogEntryJson: string }
  | {
      kind: "setArtwork"
      providerId: number
      title: string
      year?: number
      mediaKind?: "movie" | "tv"
    }

export interface SavedLinkCommandResult {
  id: string | null
  replayed: boolean
  dataVersion: number
}

export interface SavedLinkMutationResult {
  success: boolean
  dataVersion: number
  replayed: boolean
}

interface ResolvedMirrorsByUrl {
  [lazyItemUrl: string]: Array<ExtractedLink>
}

type SavedLinkExtractionState = "queued" | "complete" | "failed"

interface CreateOrUpdateSavedLinkInput {
  operationId: string
  url: string
  title?: string | undefined
  meta: string
  extractionState?: "queued" | "failed" | undefined
  extractionError?: string | undefined
  createdAt?: number | undefined
  extractionCredential?: SavedLinkExtractionCredentialWrite | null
  now: number
  realtime?: DurableObjectNamespace
}

interface CreateOrUpdateSavedLinkAttemptInput {
  database: D1Database
  userId: string
  input: CreateOrUpdateSavedLinkInput
  metadataJson: string
  extractionState: SavedLinkExtractionState
  retentionDays: number
}

interface CreateOrUpdateSavedLinkAttemptResult {
  id: string
  dataVersion: number
  changed: boolean
}

interface RunCreateOrUpdateSavedLinkAttemptsInput {
  attempt: () => Promise<CreateOrUpdateSavedLinkAttemptResult>
}

interface ExecuteCreateOrUpdateSavedLinkAttemptInput {
  attemptIndex: number
  attempt: () => Promise<CreateOrUpdateSavedLinkAttemptResult>
}

interface UpdateExistingSavedLinkInput {
  database: D1Database
  userId: string
  input: CreateOrUpdateSavedLinkInput
  existingRow: LinkRow
  metadataJson: string
  extractionState: SavedLinkExtractionState
  retentionDays: number
}

interface InsertNewSavedLinkInput {
  database: D1Database
  userId: string
  input: CreateOrUpdateSavedLinkInput
  metadataJson: string
  extractionState: SavedLinkExtractionState
  retentionDays: number
}

interface CreateNewSavedLinkRowInput {
  userId: string
  input: CreateOrUpdateSavedLinkInput
  metadataJson: string
  extractionState: SavedLinkExtractionState
  retentionDays: number
}

interface GetOldestSavedLinkInput {
  database: D1Database
  userId: string
  userLinkCount: number
}

interface SavedLinkMutationReservationInput {
  operationId: string
  command: string
  now: number
}

type SavedLinkReservationOutcome =
  | {
      kind: "completed"
      operation: CompletedSavedLinkOperation
      dataVersion: number
    }
  | { kind: "inFlight"; dataVersion: number }

interface SavedLinkOptimisticMutationAttemptResult {
  dataVersion: number
  changed: boolean
}

interface RunSavedLinkOptimisticMutationInput {
  database: D1Database
  userId: string
  attempt: () => Promise<SavedLinkOptimisticMutationAttemptResult>
}

interface SavedLinkOptimisticMutationStepInput extends RunSavedLinkOptimisticMutationInput {
  attemptsRemaining: number
}

interface UpdateSavedLinkMetaInput {
  operationId: string
  id: string
  meta: string
  now: number
  realtime?: DurableObjectNamespace
}

interface UpdateSavedLinkMetaAttemptInput {
  database: D1Database
  userId: string
  input: UpdateSavedLinkMetaInput
  metadataJson: string
}

interface ApplySavedLinkMetadataOperationInput {
  operationId: string
  id: string
  operation: SavedLinkMetadataOperation
  now: number
  realtime?: DurableObjectNamespace
}

interface ClearSavedLinksInput {
  operationId: string
  now: number
  realtime?: DurableObjectNamespace
}

const toSavedLinkExtractionCredentialLinkState = (
  row: LinkRow
): SavedLinkExtractionCredentialLinkState => ({
  url: row.url,
  extractionState: row.extraction_state,
  extractionAttempts: row.extraction_attempts,
  extractionLeaseExpiresAt: row.extraction_lease_expires_at,
  updatedAt: row.updated_at,
  metaJson: row.meta_json,
})

type OwnedLinkIdentity = Pick<LinkRow, "id" | "user_id">

const createOwnedLinkPredicate = (
  rows: ReadonlyArray<OwnedLinkIdentity>,
  idColumn: "id" | "link_id"
): string =>
  rows
    .map(
      (_, index) =>
        `(${idColumn} = ?${index * 2 + 1} AND user_id = ?${index * 2 + 2})`
    )
    .join(" OR ")

const createOwnedLinkDeletionStatements = (
  database: D1Database,
  rows: ReadonlyArray<OwnedLinkIdentity>,
  options: {
    readonly deleteExtractionCredentials?: boolean
    readonly returningDeletedLinkIds?: boolean
  } = {}
): Array<D1PreparedStatement> => {
  const bindings = rows.flatMap((row) => [row.id, row.user_id])
  const linkDeletion = database
    .prepare(
      `DELETE FROM links WHERE ${createOwnedLinkPredicate(rows, "id")}${options.returningDeletedLinkIds ? " RETURNING id" : ""}`
    )
    .bind(...bindings)
  if (options.deleteExtractionCredentials === false) {
    // The foreign key cascades this child cleanup. Keeping the links DELETE
    // last lets CHANGED_ROWS_GUARD observe the owned row write.
    return [linkDeletion]
  }
  return [
    database
      .prepare(
        `DELETE FROM saved_link_extraction_credentials WHERE ${createOwnedLinkPredicate(rows, "link_id")}`
      )
      .bind(...bindings),
    linkDeletion,
  ]
}

const createSavedLinkExistsCondition = (
  row: OwnedLinkIdentity
): OwnedWriteGuard => ({
  conditionSql: "SELECT 1 FROM links WHERE id = ?6 AND user_id = ?1",
  conditionBindings: [row.id],
})

const createSavedLinkDeletionLedgerMutation = ({
  database,
  preparation,
  row,
  now,
}: {
  database: D1Database
  preparation: StorageLedgerPreparation
  row: LinkRow
  now: number
}) =>
  applyStorageMutation({
    database,
    preparation,
    plan: {
      domain: "linkBytes",
      currentBytes: byteLength(row),
      nextBytes: 0,
      savedLinkCountDelta: -1,
    },
    now,
    condition: createSavedLinkExistsCondition(row),
  })

// The row-existence condition avoids decrementing the ledger after a concurrent delete.
const createSavedLinkDeletionLedgerStatements = (input: {
  database: D1Database
  preparation: StorageLedgerPreparation
  rows: ReadonlyArray<LinkRow>
  now: number
}): Array<D1PreparedStatement> =>
  input.rows.flatMap(
    (row) =>
      createSavedLinkDeletionLedgerMutation({
        database: input.database,
        preparation: input.preparation,
        row,
        now: input.now,
      }).statements
  )

type ClearSavedLinksResult = DeleteSavedLinksByIdsResponse

interface ExpiredLinkUserSummary {
  userId: string
  rows: Array<LinkRow>
}

interface PreparedExpiredLinkUserMutation {
  statements: Array<D1PreparedStatement>
}

interface ExpiredLinkBatchOutcome {
  deletedLinks: number
  continued: boolean
}

const parseExtractedLinks = (serializedLinks: string): Array<ExtractedLink> => [
  ...Schema.decodeUnknownSync(Schema.Array(extractedLinkSchema))(
    JSON.parse(serializedLinks)
  ),
]

const parseDebugLogEntry = (serializedEntry: string) =>
  Schema.decodeUnknownSync(linkDebugLogEntrySchema)(JSON.parse(serializedEntry))

const applyMarkOpened = (
  metadata: LinkMetadata,
  operation: Extract<SavedLinkMetadataOperation, { kind: "markOpened" }>
): void => {
  metadata.playback.openedUrls = mergeUnique(metadata.playback.openedUrls, [
    operation.linkUrl,
  ])
}

const applySetArtwork = (
  metadata: LinkMetadata,
  operation: Extract<SavedLinkMetadataOperation, { kind: "setArtwork" }>
): void => {
  metadata.artwork = {
    providerId: operation.providerId,
    title: operation.title,
    year: operation.year,
    mediaKind: operation.mediaKind,
  }
}

const pruneFreshMirrors = (
  resolvedMirrors: Readonly<ResolvedMirrorsByUrl>,
  isMirrorFresh: (mirror: ExtractedLink) => boolean
): ResolvedMirrorsByUrl => {
  const prunedResolvedMirrors: ResolvedMirrorsByUrl = {}
  for (const [lazyItemUrl, cachedMirrors] of Object.entries(resolvedMirrors)) {
    const freshCachedMirrors = cachedMirrors.filter(isMirrorFresh)
    if (freshCachedMirrors.length > 0) {
      prunedResolvedMirrors[lazyItemUrl] = freshCachedMirrors
    }
  }
  return prunedResolvedMirrors
}

const applyCacheMirrors = (
  metadata: LinkMetadata,
  operation: Extract<SavedLinkMetadataOperation, { kind: "cacheMirrors" }>,
  now: number
): void => {
  const mirrors = parseExtractedLinks(operation.mirrorsJson)
  const isMirrorFresh = (mirror: ExtractedLink): boolean =>
    mirror.expiry === undefined || mirror.expiry > now
  const prunedResolvedMirrors = pruneFreshMirrors(
    metadata.playback.resolvedMirrors ?? {},
    isMirrorFresh
  )
  const freshMirrors = mirrors.filter(isMirrorFresh)
  if (freshMirrors.length > 0) {
    prunedResolvedMirrors[operation.lazyItemUrl] = freshMirrors
  }
  metadata.playback.resolvedMirrors = prunedResolvedMirrors
}

const applyRemoveExtractedLink = (
  metadata: LinkMetadata,
  operation: Extract<
    SavedLinkMetadataOperation,
    { kind: "removeExtractedLink" }
  >
): void => {
  metadata.extraction.extractedLinks = removeLinkFromTree(
    metadata.extraction.extractedLinks,
    operation.linkKey
  )
  metadata.playback.openedUrls = metadata.playback.openedUrls.filter(
    (openedUrl) => openedUrl !== operation.linkUrl
  )
}

const appendDebugLogEntry = (
  metadata: LinkMetadata,
  debugLogEntryJson: string
): void => {
  metadata.debugLog = appendLinkDebugLog(
    metadata.debugLog,
    parseDebugLogEntry(debugLogEntryJson)
  )
}

const applyReplaceExtraction = (
  metadata: LinkMetadata,
  operation: Extract<SavedLinkMetadataOperation, { kind: "replaceExtraction" }>
): void => {
  const currentExtractionJson = JSON.stringify(
    metadata.extraction.extractedLinks
  )
  if (currentExtractionJson !== operation.expectedExtractionJson) {
    throw new Error("Saved link extraction changed; refresh and retry")
  }
  metadata.extraction.extractedLinks = parseExtractedLinks(
    operation.extractedLinksJson
  )
  if (operation.selectionFinalized === true) {
    // Only the selection dialog sets this; other replacements keep whatever
    // the stored metadata already carries.
    metadata.extraction.selectionFinalized = true
  }
  metadata.playback.resolvedMirrors = {}
  if (operation.debugLogEntryJson) {
    appendDebugLogEntry(metadata, operation.debugLogEntryJson)
  }
}

const applyAppendDebugLog = (
  metadata: LinkMetadata,
  operation: Extract<SavedLinkMetadataOperation, { kind: "appendDebugLog" }>
): void => {
  appendDebugLogEntry(metadata, operation.debugLogEntryJson)
}

const applySavedLinkMetadataOperationToMetadata = (
  metadata: LinkMetadata,
  operation: SavedLinkMetadataOperation,
  now: number
): void => {
  switch (operation.kind) {
    case "markOpened":
      applyMarkOpened(metadata, operation)
      break
    case "setArtwork":
      applySetArtwork(metadata, operation)
      break
    case "cacheMirrors":
      applyCacheMirrors(metadata, operation, now)
      break
    case "removeExtractedLink":
      applyRemoveExtractedLink(metadata, operation)
      break
    case "replaceExtraction":
      applyReplaceExtraction(metadata, operation)
      break
    case "appendDebugLog":
      applyAppendDebugLog(metadata, operation)
      break
  }
}

interface CreateSavedLinkMetadataNextRowInput {
  existingRow: LinkRow
  metadata: LinkMetadata
  operation: SavedLinkMetadataOperation
  now: number
}

const createSavedLinkMetadataNextRow = ({
  existingRow,
  metadata,
  operation,
  now,
}: CreateSavedLinkMetadataNextRowInput): LinkRow => {
  const isExtractionReplacement = operation.kind === "replaceExtraction"
  return {
    ...existingRow,
    meta_json: JSON.stringify(metadata),
    updated_at: now,
    extraction_state: isExtractionReplacement
      ? "complete"
      : existingRow.extraction_state,
    extraction_error: isExtractionReplacement
      ? null
      : existingRow.extraction_error,
    extraction_available_at: isExtractionReplacement
      ? null
      : existingRow.extraction_available_at,
    extraction_lease_expires_at: isExtractionReplacement
      ? null
      : existingRow.extraction_lease_expires_at,
  }
}

interface GuardedSavedLinkMetaWriteInput {
  readonly database: D1Database
  readonly userId: string
  readonly realtime?: DurableObjectNamespace
  readonly operationId: string
  readonly existingRow: LinkRow
  readonly nextRow: LinkRow
  readonly updateStatement: D1PreparedStatement
  readonly trailingStatement?: D1PreparedStatement
}

const executeGuardedSavedLinkMetaWrite = async ({
  database,
  userId,
  realtime,
  operationId,
  existingRow,
  nextRow,
  updateStatement,
  trailingStatement,
}: GuardedSavedLinkMetaWriteInput): Promise<OwnedWriteResult> => {
  // nextRow.updated_at is the write's clock: the ledger timestamps and the
  // applied-state guard both read it, so they cannot disagree with the
  // UPDATE statement's updated_at binding.
  const now = nextRow.updated_at
  const preparation = await ensureStorageLedger(database, userId, now)
  assertLinkSize(byteLength(nextRow))
  const applied = savedLinkMetaAppliedConditions({
    linkId: existingRow.id,
    metaJson: nextRow.meta_json,
    updatedAt: now,
  })
  const ledgerMutation = applyStorageMutation({
    database,
    preparation,
    plan: {
      domain: "linkBytes",
      currentBytes: byteLength(existingRow),
      nextBytes: byteLength(nextRow),
      savedLinkCountDelta: 0,
    },
    now,
    condition: applied.ledgerCondition,
  })
  return executeOwnedWrite({
    database,
    userId,
    realtime,
    statements: [
      ...preparation.statements,
      updateStatement,
      ...ledgerMutation.statements,
      createReservedSavedLinkOperationLinkStatement(database, {
        userId,
        operationId,
        linkId: existingRow.id,
        appliedLink: applied.appliedLink,
      }),
      ...(trailingStatement ? [trailingStatement] : []),
    ],
    guard: applied.guard,
  })
}

const canonicalizeLinkMetadataJson = (metadataJson: string): string =>
  JSON.stringify(parseCanonicalLinkMetadataJson(metadataJson))

const executeApplySavedLinkMetadataAttempt = async (
  database: D1Database,
  userId: string,
  input: ApplySavedLinkMetadataOperationInput
): Promise<SavedLinkOptimisticMutationAttemptResult> => {
  const existingRow = await requireOwnedSavedLink(database, userId, input.id)
  const metadata = parseCanonicalLinkMetadataJson(existingRow.meta_json)
  applySavedLinkMetadataOperationToMetadata(
    metadata,
    input.operation,
    input.now
  )
  const nextRow = createSavedLinkMetadataNextRow({
    existingRow,
    metadata,
    operation: input.operation,
    now: input.now,
  })
  return executeGuardedSavedLinkMetaWrite({
    database,
    userId,
    realtime: input.realtime,
    operationId: input.operationId,
    existingRow,
    nextRow,
    updateStatement: database
      .prepare(
        "UPDATE links SET meta_json = ?3, updated_at = ?4, extraction_state = ?5, extraction_error = ?6, extraction_available_at = ?7, extraction_lease_expires_at = ?8 WHERE id = ?1 AND user_id = ?2 AND meta_json IS ?9"
      )
      .bind(
        existingRow.id,
        userId,
        nextRow.meta_json,
        nextRow.updated_at,
        nextRow.extraction_state,
        nextRow.extraction_error,
        nextRow.extraction_available_at,
        nextRow.extraction_lease_expires_at,
        existingRow.meta_json
      ),
  })
}

const executeUpdateSavedLinkMetaAttempt = async ({
  database,
  userId,
  input,
  metadataJson,
}: UpdateSavedLinkMetaAttemptInput): Promise<SavedLinkOptimisticMutationAttemptResult> => {
  const existingRow = await requireOwnedSavedLink(database, userId, input.id)
  const nextRow: LinkRow = {
    ...existingRow,
    meta_json: metadataJson,
    updated_at: input.now,
  }
  return executeGuardedSavedLinkMetaWrite({
    database,
    userId,
    realtime: input.realtime,
    operationId: input.operationId,
    existingRow,
    nextRow,
    updateStatement: database
      .prepare(
        "UPDATE links SET meta_json = ?3, updated_at = ?4 WHERE id = ?1 AND user_id = ?2 AND meta_json IS ?5"
      )
      .bind(
        existingRow.id,
        userId,
        metadataJson,
        input.now,
        existingRow.meta_json
      ),
  })
}

const executeDeleteSavedLink = async (
  database: D1Database,
  userId: string,
  input: {
    operationId: string
    id: string
    now: number
    realtime?: DurableObjectNamespace
  }
): Promise<SavedLinkMutationResult> => {
  const existingRow = await requireOwnedSavedLink(database, userId, input.id)
  const preparation = await ensureStorageLedger(database, userId, input.now)
  const deleteOperation = {
    userId,
    operationId: input.operationId,
    linkId: existingRow.id,
  }
  const ledgerMutation = applyStorageMutation({
    database,
    preparation,
    plan: {
      domain: "linkBytes",
      currentBytes: byteLength(existingRow),
      nextBytes: 0,
      savedLinkCountDelta: -1,
    },
    now: input.now,
    condition: createSavedLinkDeleteLedgerCondition(deleteOperation),
  })
  const { dataVersion, changed } = await executeOwnedWrite({
    database,
    userId,
    realtime: input.realtime,
    statements: [
      ...preparation.statements,
      createSavedLinkDeleteClaimStatement(database, deleteOperation),
      ...ledgerMutation.statements,
      ...createOwnedLinkDeletionStatements(database, [existingRow]),
      createSavedLinkDeleteCompletionStatement(database, deleteOperation),
    ],
    guard: createSavedLinkDeleteGuard(deleteOperation),
  })
  if (!changed) {
    throw new LinkNotFoundError()
  }
  return { success: true, replayed: false, dataVersion }
}

const executeClearSavedLinks = async (
  database: D1Database,
  userId: string,
  input: ClearSavedLinksInput
): Promise<ClearSavedLinksResult> => {
  let preparation = await ensureStorageLedger(database, userId, input.now)
  let { savedLinkCount } = preparation.ledger
  if (savedLinkCount === 0) {
    const completed = await completeSavedLinkOperationIfNoSavedLinks(database, {
      userId,
      operationId: input.operationId,
    })
    if (completed) {
      return {
        success: true,
        replayed: false,
        deletedLinks: 0,
        dataVersion: await getDataVersion(database, userId),
      }
    }
    // The no-link precondition no longer holds, so refresh the ledger and clear
    // it under the normal owned-write transaction.
    preparation = await ensureStorageLedger(database, userId, input.now)
    ;({ savedLinkCount } = preparation.ledger)
    if (savedLinkCount === 0) {
      return {
        success: false,
        replayed: false,
        deletedLinks: 0,
        dataVersion: await getDataVersion(database, userId),
      }
    }
  }
  const { dataVersion, statementResults } = await executeOwnedWrite({
    database,
    userId,
    realtime: input.realtime,
    statements: [
      ...preparation.statements,
      database
        .prepare("SELECT COUNT(*) AS count FROM links WHERE user_id = ?1")
        .bind(userId),
      database
        .prepare(
          "DELETE FROM saved_link_extraction_credentials WHERE user_id = ?1"
        )
        .bind(userId),
      database.prepare("DELETE FROM links WHERE user_id = ?1").bind(userId),
      createClearSavedLinksLedgerStatement(database, userId, input.now),
      createSavedLinkOperationCompletionStatement(database, {
        userId,
        operationId: input.operationId,
      }),
    ],
  })
  // SAFETY: the count statement is the first statement after preparation and
  // returns one row with the number of links cleared in this batch.
  const deletedLinksRow = statementResults[preparation.statements.length]
    ?.results?.[0] as { count: number } | undefined
  return {
    success: true,
    replayed: false,
    deletedLinks: deletedLinksRow?.count ?? 0,
    dataVersion,
  }
}

interface SavedLinkOperationReplay {
  operation: CompletedSavedLinkOperation
  dataVersion: number
}

const findSavedLinkOperationReplay = async (
  database: D1Database,
  input: SavedLinkCommandOperationKey
): Promise<SavedLinkOperationReplay | undefined> => {
  const operation = await findCompletedSavedLinkOperation(
    database,
    input.userId,
    input.operationId
  )
  if (!operation) {
    return undefined
  }
  return {
    operation,
    dataVersion: await getDataVersion(database, input.userId),
  }
}

const resolveSavedLinkReservationConflict = async (
  database: D1Database,
  input: SavedLinkCommandOperationKey
): Promise<SavedLinkReservationOutcome> => {
  const replay = await findSavedLinkOperationReplay(database, input)
  if (replay) {
    return {
      kind: "completed",
      operation: replay.operation,
      dataVersion: replay.dataVersion,
    }
  }
  return {
    kind: "inFlight",
    dataVersion: await getDataVersion(database, input.userId),
  }
}

interface WithReservedSavedLinkMutationInput
  extends SavedLinkCommandOperationKey, SavedLinkMutationReservationInput {
  database: D1Database
}

interface SavedLinkMutationExecution<Result> {
  result: Result
  completed: boolean
}

interface WithReservedSavedLinkMutationHandlers<Result> {
  onReplay: (
    operation: CompletedSavedLinkOperation,
    dataVersion: number
  ) => Result
  onInFlight: (dataVersion: number) => Result
  mutate: () => Promise<SavedLinkMutationExecution<Result>>
}

const withReservedSavedLinkMutation = async <Result>(
  input: WithReservedSavedLinkMutationInput,
  handlers: WithReservedSavedLinkMutationHandlers<Result>
): Promise<Result> => {
  const operationKey = {
    userId: input.userId,
    operationId: input.operationId,
  }
  const replay = await findSavedLinkOperationReplay(
    input.database,
    operationKey
  )
  if (replay) {
    return handlers.onReplay(replay.operation, replay.dataVersion)
  }
  const reserved = await reserveSavedLinkCommandOperation(input.database, {
    ...operationKey,
    command: input.command,
    now: input.now,
  })
  if (!reserved) {
    const outcome = await resolveSavedLinkReservationConflict(
      input.database,
      operationKey
    )
    return outcome.kind === "completed"
      ? handlers.onReplay(outcome.operation, outcome.dataVersion)
      : handlers.onInFlight(outcome.dataVersion)
  }
  let execution: SavedLinkMutationExecution<Result>
  try {
    execution = await handlers.mutate()
  } catch (error) {
    await releaseReservedSavedLinkCommandOperation(input.database, operationKey)
    throw error
  }
  if (!execution.completed) {
    await releaseReservedSavedLinkCommandOperation(input.database, operationKey)
  }
  return execution.result
}

const attemptNextSavedLinkOptimisticMutation = async ({
  database,
  userId,
  attempt,
  attemptsRemaining,
}: SavedLinkOptimisticMutationStepInput): Promise<SavedLinkMutationResult> => {
  const result = await attempt()
  if (result.changed) {
    return {
      success: true,
      replayed: false,
      dataVersion: result.dataVersion,
    }
  }
  if (attemptsRemaining <= 1) {
    return {
      success: false,
      replayed: false,
      dataVersion: await getDataVersion(database, userId),
    }
  }
  return attemptNextSavedLinkOptimisticMutation({
    database,
    userId,
    attempt,
    attemptsRemaining: attemptsRemaining - 1,
  })
}

const runSavedLinkOptimisticMutation = async ({
  database,
  userId,
  attempt,
}: RunSavedLinkOptimisticMutationInput): Promise<SavedLinkMutationResult> =>
  attemptNextSavedLinkOptimisticMutation({
    database,
    userId,
    attempt,
    attemptsRemaining: SAVED_LINK_OPTIMISTIC_RETRY_ATTEMPTS,
  })

const updateExistingSavedLink = async ({
  database,
  userId,
  input,
  existingRow,
  metadataJson,
  extractionState,
  retentionDays,
}: UpdateExistingSavedLinkInput): Promise<CreateOrUpdateSavedLinkAttemptResult> => {
  // A duplicate save may arrive after the worker claims the link but before it
  // reads its credential. Preserve that live lease and let a new credential
  // replace the old one without resetting the worker's extraction ownership.
  const preservesActiveExtraction =
    extractionState === "queued" && existingRow.extraction_state === "running"
  const nextExtractionState = preservesActiveExtraction
    ? existingRow.extraction_state
    : extractionState
  let nextExtractionAttempts = existingRow.extraction_attempts
  let nextExtractionAvailableAt = existingRow.extraction_available_at
  if (!preservesActiveExtraction) {
    nextExtractionAttempts =
      extractionState === "queued" ? 0 : existingRow.extraction_attempts
    nextExtractionAvailableAt = extractionState === "queued" ? input.now : null
  }
  let nextExtractionError = null
  if (preservesActiveExtraction) {
    nextExtractionError = existingRow.extraction_error
  } else if (extractionState === "failed") {
    nextExtractionError = input.extractionError ?? "Extraction failed"
  }
  const nextRow: LinkRow = {
    ...existingRow,
    title: input.title ?? existingRow.title,
    meta_json: metadataJson,
    created_at: input.createdAt ?? existingRow.created_at,
    updated_at: input.now,
    expires_at: input.now + retentionDays * DAY_MS,
    extraction_state: nextExtractionState,
    extraction_error: nextExtractionError,
    extraction_attempts:
      !preservesActiveExtraction && extractionState === "failed"
        ? Math.max(1, existingRow.extraction_attempts)
        : nextExtractionAttempts,
    extraction_available_at:
      extractionState === "failed" ? null : nextExtractionAvailableAt,
    extraction_lease_expires_at: preservesActiveExtraction
      ? existingRow.extraction_lease_expires_at
      : null,
  }
  let extractionCredentialStatement: D1PreparedStatement | undefined
  if (extractionState === "queued") {
    if (input.extractionCredential) {
      extractionCredentialStatement =
        createUpsertSavedLinkExtractionCredentialStatement({
          database,
          userId,
          linkId: existingRow.id,
          operationId: input.operationId,
          targetUrl: input.extractionCredential.targetUrl,
          credential: input.extractionCredential,
          expectedLink: toSavedLinkExtractionCredentialLinkState(nextRow),
        })
    } else if (!preservesActiveExtraction) {
      extractionCredentialStatement =
        createConditionalDeleteSavedLinkExtractionCredentialStatement({
          database,
          userId,
          linkId: existingRow.id,
          operationId: input.operationId,
          targetUrl: nextRow.url,
          expectedLink: toSavedLinkExtractionCredentialLinkState(nextRow),
        })
    }
  }
  const { dataVersion, changed } = await executeGuardedSavedLinkMetaWrite({
    database,
    userId,
    realtime: input.realtime,
    operationId: input.operationId,
    existingRow,
    nextRow,
    updateStatement: database
      .prepare(
        `UPDATE links SET title = ?3, meta_json = ?4, created_at = ?5, updated_at = ?6, expires_at = ?7, extraction_state = ?8, extraction_error = ?9, extraction_attempts = ?10, extraction_available_at = ?11, extraction_lease_expires_at = ?12 WHERE id = ?1 AND user_id = ?2 AND meta_json IS ?13 AND extraction_state = ?14 AND extraction_attempts = ?15 AND ${createNullableColumnEqualityCondition("extraction_available_at", "?16")} AND ${createNullableColumnEqualityCondition("extraction_lease_expires_at", "?17")} AND created_at = ?18`
      )
      .bind(
        existingRow.id,
        userId,
        nextRow.title,
        metadataJson,
        nextRow.created_at,
        input.now,
        nextRow.expires_at,
        nextRow.extraction_state,
        nextRow.extraction_error,
        nextRow.extraction_attempts,
        nextRow.extraction_available_at,
        nextRow.extraction_lease_expires_at,
        existingRow.meta_json,
        existingRow.extraction_state,
        existingRow.extraction_attempts,
        existingRow.extraction_available_at,
        existingRow.extraction_lease_expires_at,
        existingRow.created_at
      ),
    trailingStatement: extractionCredentialStatement,
  })
  return { id: existingRow.id, dataVersion, changed }
}

const getOldestSavedLinkIfAtCapacity = async ({
  database,
  userId,
  userLinkCount,
}: GetOldestSavedLinkInput): Promise<LinkRow | undefined> => {
  if (userLinkCount < LINKS_MAX_COUNT) {
    return undefined
  }
  return (
    (await database
      .prepare(
        `SELECT ${SAVED_LINK_COLUMNS} FROM links WHERE user_id = ?1 ORDER BY created_at ASC LIMIT 1`
      )
      .bind(userId)
      .first<LinkRow>()) ?? undefined
  )
}

const createNewSavedLinkRow = ({
  userId,
  input,
  metadataJson,
  extractionState,
  retentionDays,
}: CreateNewSavedLinkRowInput): LinkRow => ({
  id: createOpaqueId(),
  user_id: userId,
  url: input.url,
  title: input.title ?? null,
  meta_json: metadataJson,
  opened_at: null,
  created_at: input.createdAt ?? input.now,
  updated_at: input.now,
  expires_at: input.now + retentionDays * DAY_MS,
  extraction_state: extractionState,
  extraction_error:
    extractionState === "failed"
      ? (input.extractionError ?? "Extraction failed")
      : null,
  extraction_attempts: extractionState === "failed" ? 1 : 0,
  extraction_available_at: extractionState === "queued" ? input.now : null,
  extraction_lease_expires_at: null,
})

const insertNewSavedLink = async ({
  database,
  userId,
  input,
  metadataJson,
  extractionState,
  retentionDays,
}: InsertNewSavedLinkInput): Promise<CreateOrUpdateSavedLinkAttemptResult> => {
  const countRow = await database
    .prepare("SELECT COUNT(*) AS count FROM links WHERE user_id = ?1")
    .bind(userId)
    .first<{ count: number }>()
  const userLinkCount = countRow?.count ?? 0
  const oldestRow = await getOldestSavedLinkIfAtCapacity({
    database,
    userId,
    userLinkCount,
  })
  const newRow = createNewSavedLinkRow({
    userId,
    input,
    metadataJson,
    extractionState,
    retentionDays,
  })
  const preparation = await ensureStorageLedger(database, userId, input.now)
  assertLinkSize(byteLength(newRow))
  const evictionMutation = oldestRow
    ? createSavedLinkDeletionLedgerMutation({
        database,
        preparation,
        row: oldestRow,
        now: input.now,
      })
    : undefined
  const insertionMutation = applyStorageMutation({
    database,
    preparation,
    plan: {
      domain: "linkBytes",
      currentBytes: 0,
      nextBytes: byteLength(newRow),
      savedLinkCountDelta: 1,
    },
    now: input.now,
  })
  const { dataVersion } = await executeOwnedWrite({
    database,
    userId,
    realtime: input.realtime,
    statements: [
      ...preparation.statements,
      ...(evictionMutation?.statements ?? []),
      ...(oldestRow
        ? [...createOwnedLinkDeletionStatements(database, [oldestRow])]
        : []),
      database
        .prepare(
          "INSERT INTO links (id, user_id, url, title, meta_json, opened_at, created_at, updated_at, expires_at, extraction_state, extraction_error, extraction_attempts, extraction_available_at, extraction_lease_expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)"
        )
        .bind(
          newRow.id,
          newRow.user_id,
          newRow.url,
          newRow.title,
          newRow.meta_json,
          newRow.opened_at,
          newRow.created_at,
          newRow.updated_at,
          newRow.expires_at,
          newRow.extraction_state,
          newRow.extraction_error,
          newRow.extraction_attempts,
          newRow.extraction_available_at,
          newRow.extraction_lease_expires_at
        ),
      ...insertionMutation.statements,
      createReservedSavedLinkOperationLinkStatement(database, {
        userId,
        operationId: input.operationId,
        linkId: newRow.id,
      }),
      ...(extractionState === "queued" && input.extractionCredential
        ? [
            createUpsertSavedLinkExtractionCredentialStatement({
              database,
              userId,
              linkId: newRow.id,
              operationId: input.operationId,
              targetUrl: input.extractionCredential.targetUrl,
              credential: input.extractionCredential,
              expectedLink: toSavedLinkExtractionCredentialLinkState(newRow),
            }),
          ]
        : []),
    ],
  })
  return { id: newRow.id, dataVersion, changed: true }
}

const createOrUpdateSavedLinkAttempt = async ({
  database,
  userId,
  input,
  metadataJson,
  extractionState,
  retentionDays,
}: CreateOrUpdateSavedLinkAttemptInput): Promise<CreateOrUpdateSavedLinkAttemptResult> => {
  const existingRow = await database
    .prepare(
      `SELECT ${SAVED_LINK_COLUMNS} FROM links WHERE user_id = ?1 AND url = ?2`
    )
    .bind(userId, input.url)
    .first<LinkRow>()
  // The client's title for an untitled folder is only a placeholder, so the
  // server numbers it here, once, for both the foreground and background paths.
  const metadata = parseCanonicalLinkMetadataJson(metadataJson)
  const { extractedLinks } = metadata.extraction
  const attemptInput = isUntitledFolder(
    input.url,
    toFlatMeta(metadata),
    extractedLinks
  )
    ? {
        ...input,
        title: await resolveUntitledFolderTitle({
          database,
          userId,
          excludedLinkId: existingRow?.id,
          extractedLinks,
        }),
      }
    : input
  if (existingRow) {
    return updateExistingSavedLink({
      database,
      userId,
      input: attemptInput,
      existingRow,
      metadataJson,
      extractionState,
      retentionDays,
    })
  }
  return insertNewSavedLink({
    database,
    userId,
    input: attemptInput,
    metadataJson,
    extractionState,
    retentionDays,
  })
}

const isConcurrentCreateConflict = (error: Error): boolean =>
  error.message.includes("UNIQUE constraint failed: links.user_id, links.url")

const executeCreateOrUpdateSavedLinkAttempt = async ({
  attemptIndex,
  attempt,
}: ExecuteCreateOrUpdateSavedLinkAttemptInput): Promise<
  CreateOrUpdateSavedLinkAttemptResult | undefined
> => {
  try {
    return await attempt()
  } catch (error) {
    if (
      attemptIndex === 0 &&
      error instanceof Error &&
      isConcurrentCreateConflict(error)
    ) {
      return undefined
    }
    throw error
  }
}

const runNextCreateOrUpdateSavedLinkAttempt = async ({
  attemptIndex,
  attempt,
}: ExecuteCreateOrUpdateSavedLinkAttemptInput): Promise<SavedLinkCommandResult> => {
  const result = await executeCreateOrUpdateSavedLinkAttempt({
    attemptIndex,
    attempt,
  })
  if (result?.changed) {
    return {
      id: result.id,
      replayed: false,
      dataVersion: result.dataVersion,
    }
  }
  if (attemptIndex + 1 >= SAVED_LINK_OPTIMISTIC_RETRY_ATTEMPTS) {
    throw new Error("Saved link changed while saving; retry")
  }
  return runNextCreateOrUpdateSavedLinkAttempt({
    attemptIndex: attemptIndex + 1,
    attempt,
  })
}

const runCreateOrUpdateSavedLinkAttempts = async ({
  attempt,
}: RunCreateOrUpdateSavedLinkAttemptsInput): Promise<SavedLinkCommandResult> =>
  runNextCreateOrUpdateSavedLinkAttempt({
    attemptIndex: 0,
    attempt,
  })

export const getUserRetentionDays = async (
  database: D1Database,
  userId: string
): Promise<number> => {
  const row = await database
    .prepare("SELECT storage_retention_days FROM users WHERE id = ?1")
    .bind(userId)
    .first<{ storage_retention_days: number }>()
  return row?.storage_retention_days ?? DEFAULT_RETENTION_DAYS
}

const getRetentionCutoff = (now: number, retentionDays: number): number =>
  now - retentionDays * DAY_MS

interface CountExpiredLinksForUserInput {
  database: D1Database
  userId: string
  retentionDays: number
  now: number
}

export const countExpiredLinksForUser = async ({
  database,
  userId,
  retentionDays,
  now,
}: CountExpiredLinksForUserInput): Promise<number> => {
  const row = await database
    .prepare(
      "SELECT COUNT(*) AS expired FROM links WHERE user_id = ?1 AND created_at < ?2"
    )
    .bind(userId, getRetentionCutoff(now, retentionDays))
    .first<{ expired: number }>()
  return row?.expired ?? 0
}

export const listSavedLinksWithDataVersion = async (
  database: D1Database,
  userId: string,
  now: number
): Promise<{ results: Array<SavedLinkRecord>; dataVersion: number }> => {
  // The retention cutoff is derived inside the links query itself so the
  // retention read joins the same batch as the links and version reads;
  // reading retention first would add a sequential D1 round trip to every
  // library load.
  // Keep the SQL cutoff equivalent to getRetentionCutoff, including its
  // default-retention behavior when the user row is absent.
  const batchResults = await database.batch([
    database
      .prepare(
        `SELECT ${SAVED_LINK_COLUMNS} FROM links
         WHERE user_id = ?1
           AND created_at >= ?2 - COALESCE((SELECT storage_retention_days FROM users WHERE id = ?1), ?3) * ?4
         ORDER BY created_at DESC LIMIT ?5`
      )
      .bind(userId, now, DEFAULT_RETENTION_DAYS, DAY_MS, LINKS_MAX_COUNT),
    database
      .prepare("SELECT data_version FROM users WHERE id = ?1")
      .bind(userId),
  ])
  // SAFETY: the batch is one transaction, so items and version are read
  // atomically; the row shapes match SAVED_LINK_COLUMNS and users.data_version.
  const linkRows = (batchResults[0]?.results ?? []) as Array<LinkRow>
  // SAFETY: see the linkRows invariant; the users row is keyed by user id.
  const versionRow = batchResults[1]?.results?.[0] as
    | { data_version: number }
    | undefined
  return {
    results: (linkRows ?? []).map(mapLinkRow),
    dataVersion: versionRow?.data_version ?? 0,
  }
}

export const createOrUpdateSavedLink = async (
  database: D1Database,
  userId: string,
  input: CreateOrUpdateSavedLinkInput
): Promise<SavedLinkCommandResult> =>
  withReservedSavedLinkMutation(
    {
      database,
      userId,
      operationId: input.operationId,
      command: "create-or-update",
      now: input.now,
    },
    {
      onReplay: (operation, dataVersion) => ({
        id: operation.linkId,
        replayed: true,
        dataVersion,
      }),
      onInFlight: (dataVersion) => ({
        id: null,
        replayed: false,
        dataVersion,
      }),
      mutate: async () => {
        const retentionDays = await getUserRetentionDays(database, userId)
        await deleteExpiredLinksForUser({
          database,
          userId,
          retentionDays,
          now: input.now,
          realtime: input.realtime,
        })

        const metadataJson = canonicalizeLinkMetadataJson(input.meta)
        const extractionState = input.extractionState ?? "complete"
        const result = await runCreateOrUpdateSavedLinkAttempts({
          attempt: () =>
            createOrUpdateSavedLinkAttempt({
              database,
              userId,
              input,
              metadataJson,
              extractionState,
              retentionDays,
            }),
        })
        return { result, completed: true }
      },
    }
  )

export const updateSavedLinkMeta = async (
  database: D1Database,
  userId: string,
  input: UpdateSavedLinkMetaInput
): Promise<SavedLinkMutationResult> =>
  withReservedSavedLinkMutation(
    {
      database,
      userId,
      operationId: input.operationId,
      command: "update-meta",
      now: input.now,
    },
    {
      onReplay: (_operation, dataVersion) => ({
        success: true,
        replayed: true,
        dataVersion,
      }),
      onInFlight: (dataVersion) => ({
        success: false,
        replayed: false,
        dataVersion,
      }),
      mutate: async () => {
        const metadataJson = canonicalizeLinkMetadataJson(input.meta)
        const result = await runSavedLinkOptimisticMutation({
          database,
          userId,
          attempt: () =>
            executeUpdateSavedLinkMetaAttempt({
              database,
              userId,
              input,
              metadataJson,
            }),
        })
        return { result, completed: result.success }
      },
    }
  )

export const applySavedLinkMetadataOperation = async (
  database: D1Database,
  userId: string,
  input: ApplySavedLinkMetadataOperationInput
): Promise<SavedLinkMutationResult> =>
  withReservedSavedLinkMutation(
    {
      database,
      userId,
      operationId: input.operationId,
      command: "apply-metadata-operation",
      now: input.now,
    },
    {
      onReplay: (_operation, dataVersion) => ({
        success: true,
        replayed: true,
        dataVersion,
      }),
      onInFlight: (dataVersion) => ({
        success: false,
        replayed: false,
        dataVersion,
      }),
      mutate: async () => {
        const result = await runSavedLinkOptimisticMutation({
          database,
          userId,
          attempt: () =>
            executeApplySavedLinkMetadataAttempt(database, userId, input),
        })
        return { result, completed: result.success }
      },
    }
  )

export const deleteSavedLinkById = async (
  database: D1Database,
  userId: string,
  input: {
    operationId: string
    id: string
    now: number
    realtime?: DurableObjectNamespace
  }
): Promise<SavedLinkMutationResult> =>
  withReservedSavedLinkMutation(
    {
      database,
      userId,
      operationId: input.operationId,
      command: "delete",
      now: input.now,
    },
    {
      onReplay: (_operation, dataVersion) => ({
        success: true,
        replayed: true,
        dataVersion,
      }),
      onInFlight: (dataVersion) => ({
        success: false,
        replayed: false,
        dataVersion,
      }),
      mutate: async () => ({
        result: await executeDeleteSavedLink(database, userId, input),
        completed: true,
      }),
    }
  )

export const clearSavedLinks = async (
  database: D1Database,
  userId: string,
  input: ClearSavedLinksInput
): Promise<ClearSavedLinksResult> =>
  withReservedSavedLinkMutation(
    {
      database,
      userId,
      operationId: input.operationId,
      command: "clear",
      now: input.now,
    },
    {
      onReplay: (_operation, dataVersion) => ({
        success: true,
        replayed: true,
        deletedLinks: 0,
        dataVersion,
      }),
      onInFlight: (dataVersion) => ({
        success: false,
        replayed: false,
        deletedLinks: 0,
        dataVersion,
      }),
      mutate: async () => {
        const result = await executeClearSavedLinks(database, userId, input)
        return { result, completed: result.success }
      },
    }
  )

interface DeleteSavedLinksByIdsInput {
  operationId: string
  ids: ReadonlyArray<string>
  now: number
  realtime?: DurableObjectNamespace
}

export type DeleteSavedLinksByIdsResult = DeleteSavedLinksByIdsResponse

const executeDeleteSavedLinksByIds = async (
  database: D1Database,
  userId: string,
  input: DeleteSavedLinksByIdsInput
): Promise<SavedLinkMutationExecution<DeleteSavedLinksByIdsResult>> => {
  const ids = [...new Set(input.ids)]
  const rows =
    ids.length === 0
      ? []
      : (
          await database
            .prepare(
              `SELECT ${SAVED_LINK_COLUMNS} FROM links WHERE user_id = ?1 AND id IN (${ids.map((_, index) => `?${index + 2}`).join(", ")})`
            )
            .bind(userId, ...ids)
            .all<LinkRow>()
        ).results
  if (rows.length === 0) {
    await database.batch([
      createSavedLinkOperationCompletionStatement(database, {
        userId,
        operationId: input.operationId,
      }),
    ])
    return {
      result: {
        success: true,
        replayed: false,
        deletedLinks: 0,
        dataVersion: await getDataVersion(database, userId),
      },
      completed: true,
    }
  }
  const preparation = await ensureStorageLedger(database, userId, input.now)
  const ledgerStatements = createSavedLinkDeletionLedgerStatements({
    database,
    preparation,
    rows,
    now: input.now,
  })
  const { dataVersion, statementResults } = await executeOwnedWrite({
    database,
    userId,
    realtime: input.realtime,
    statements: [
      ...preparation.statements,
      ...ledgerStatements,
      createSavedLinkOperationCompletionStatement(database, {
        userId,
        operationId: input.operationId,
      }),
      ...createOwnedLinkDeletionStatements(database, rows, {
        returningDeletedLinkIds: true,
      }),
    ],
    guard: CHANGED_ROWS_GUARD,
  })
  return {
    result: {
      success: true,
      replayed: false,
      deletedLinks: statementResults.at(-2)?.results?.length ?? 0,
      dataVersion,
    },
    completed: true,
  }
}

export const deleteSavedLinksByIds = async (
  database: D1Database,
  userId: string,
  input: DeleteSavedLinksByIdsInput
): Promise<DeleteSavedLinksByIdsResult> =>
  withReservedSavedLinkMutation(
    {
      database,
      userId,
      operationId: input.operationId,
      command: "delete-many",
      now: input.now,
    },
    {
      onReplay: (_operation, dataVersion) => ({
        success: true,
        replayed: true,
        deletedLinks: 0,
        dataVersion,
      }),
      onInFlight: (dataVersion) => ({
        success: false,
        replayed: false,
        deletedLinks: 0,
        dataVersion,
      }),
      mutate: () => executeDeleteSavedLinksByIds(database, userId, input),
    }
  )

interface DeleteExpiredLinksForUserInput {
  database: D1Database
  userId: string
  retentionDays: number
  now: number
  realtime?: DurableObjectNamespace
}

export const deleteExpiredLinksForUser = async ({
  database,
  userId,
  retentionDays,
  now,
  realtime,
}: DeleteExpiredLinksForUserInput): Promise<{
  deletedCount: number
  dataVersion: number
}> => {
  const cutoff = getRetentionCutoff(now, retentionDays)
  const { results } = await database
    .prepare(
      `SELECT ${SAVED_LINK_COLUMNS} FROM links WHERE user_id = ?1 AND created_at < ?2 ORDER BY created_at ASC LIMIT ?3`
    )
    .bind(userId, cutoff, LINK_RETENTION_BATCH_SIZE)
    .all<LinkRow>()
  if (results.length === 0) {
    return {
      deletedCount: 0,
      dataVersion: await getDataVersion(database, userId),
    }
  }
  const preparation = await ensureStorageLedger(database, userId, now)
  const ledgerStatements = createSavedLinkDeletionLedgerStatements({
    database,
    preparation,
    rows: results,
    now,
  })
  const { dataVersion } = await executeOwnedWrite({
    database,
    userId,
    realtime,
    statements: [
      ...preparation.statements,
      ...ledgerStatements,
      ...createOwnedLinkDeletionStatements(database, results, {
        deleteExtractionCredentials: false,
      }),
    ],
    guard: CHANGED_ROWS_GUARD,
  })
  return { deletedCount: results.length, dataVersion }
}

const loadExpiredLinkBatch = async (
  database: D1Database,
  now: number
): Promise<Array<LinkRow> | undefined> => {
  const { results } = await database
    .prepare(
      `SELECT ${SAVED_LINK_COLUMNS} FROM links WHERE expires_at IS NOT NULL AND expires_at <= ?1 LIMIT ?2`
    )
    .bind(now, LINK_RETENTION_BATCH_SIZE)
    .all<LinkRow>()
  return results.length === 0 ? undefined : results
}

const summarizeExpiredLinksByUser = (
  rows: ReadonlyArray<LinkRow>
): Array<ExpiredLinkUserSummary> => {
  const summariesByUser = new Map<string, ExpiredLinkUserSummary>()
  for (const row of rows) {
    const existingSummary = summariesByUser.get(row.user_id)
    if (existingSummary) {
      existingSummary.rows.push(row)
      continue
    }
    summariesByUser.set(row.user_id, {
      userId: row.user_id,
      rows: [row],
    })
  }
  return [...summariesByUser.values()]
}

const prepareExpiredLinkUserMutation = async (
  database: D1Database,
  summary: ExpiredLinkUserSummary,
  now: number
): Promise<PreparedExpiredLinkUserMutation> => {
  const preparation = await ensureStorageLedger(database, summary.userId, now)
  const ledgerStatements = createSavedLinkDeletionLedgerStatements({
    database,
    preparation,
    rows: summary.rows,
    now,
  })
  return {
    statements: [
      ...preparation.statements,
      ...ledgerStatements,
      ...createOwnedLinkDeletionStatements(database, summary.rows, {
        deleteExtractionCredentials: false,
      }),
    ],
  }
}

const prepareExpiredLinkBatchWrites = async (
  database: D1Database,
  rows: ReadonlyArray<LinkRow>,
  now: number
): Promise<{
  writes: Array<{
    userId: string
    statements: Array<D1PreparedStatement>
    guard: typeof CHANGED_ROWS_GUARD
  }>
}> => {
  const summaries = summarizeExpiredLinksByUser(rows)
  const preparedUsers = await Promise.all(
    summaries.map((summary) =>
      prepareExpiredLinkUserMutation(database, summary, now)
    )
  )
  return {
    writes: summaries.map((summary, index) => ({
      userId: summary.userId,
      statements: preparedUsers[index]?.statements ?? [],
      guard: CHANGED_ROWS_GUARD,
    })),
  }
}

const processExpiredLinkBatch = async (
  database: D1Database,
  now: number,
  realtime?: DurableObjectNamespace
): Promise<ExpiredLinkBatchOutcome | undefined> => {
  const rows = await loadExpiredLinkBatch(database, now)
  if (!rows) {
    return undefined
  }
  const { writes } = await prepareExpiredLinkBatchWrites(database, rows, now)
  await executeOwnedWriteBatch({ database, realtime, writes })
  return {
    deletedLinks: rows.length,
    continued: rows.length === LINK_RETENTION_BATCH_SIZE,
  }
}

export interface RetentionSweepOutcome {
  deletedLinks: number
  continued: boolean
}

interface ExpiredLinkSweepState {
  database: D1Database
  now: number
  realtime?: DurableObjectNamespace
  batchesRemaining: number
  deletedLinks: number
}

const sweepNextExpiredLinkBatch = async ({
  database,
  now,
  realtime,
  batchesRemaining,
  deletedLinks,
}: ExpiredLinkSweepState): Promise<RetentionSweepOutcome> => {
  if (batchesRemaining === 0) {
    return { deletedLinks, continued: true }
  }
  const batchOutcome = await processExpiredLinkBatch(database, now, realtime)
  if (!batchOutcome) {
    return { deletedLinks, continued: false }
  }
  const nextDeletedLinks = deletedLinks + batchOutcome.deletedLinks
  if (!batchOutcome.continued) {
    return { deletedLinks: nextDeletedLinks, continued: false }
  }
  return sweepNextExpiredLinkBatch({
    database,
    now,
    realtime,
    batchesRemaining: batchesRemaining - 1,
    deletedLinks: nextDeletedLinks,
  })
}

export const sweepExpiredLinks = async (
  database: D1Database,
  now: number,
  realtime?: DurableObjectNamespace
): Promise<RetentionSweepOutcome> =>
  sweepNextExpiredLinkBatch({
    database,
    now,
    realtime,
    batchesRemaining: RETENTION_SWEEP_MAX_BATCHES_PER_RUN,
    deletedLinks: 0,
  })

export const cleanupSavedLinkCommandOperations = async (
  database: D1Database,
  now: number
): Promise<{ deleted: number }> => {
  const result = await database
    .prepare(
      "DELETE FROM link_command_operations WHERE rowid IN (SELECT rowid FROM link_command_operations WHERE expires_at <= ?1 LIMIT ?2)"
    )
    .bind(now, SAVED_LINK_COMMAND_OPERATION_CLEANUP_BATCH_SIZE)
    .run()
  return { deleted: result.meta.changes ?? 0 }
}
