import { appendLinkDebugLog } from "~shared/link-debug-log"

import { createLinkMetadata } from "~/features/links/link-metadata-normalization"
import { parseCanonicalLinkMetadataJson } from "~/features/links/storage-schemas"
import type {
  ExtractedLink,
  LinkDebugLogEntry,
  LinkMetadata,
  MetaData,
} from "~/features/links/types"

import { getLinkTitle, isUntitledFolder } from "../../shared/link-title"
import {
  LINK_EXTRACTION_LEASE_MS,
  LINK_EXTRACTION_MAX_PENDING_RETRY_SECONDS,
} from "../constants"
import { executeOwnedWrite, getDataVersion } from "./data-version"
import { createOrUpdateSavedLink } from "./links"
import type { SavedLinkMutationResult } from "./links"
import type { LinkRow } from "./rows"
import { createConditionalDeleteSavedLinkExtractionCredentialStatement } from "./saved-link-extraction-credentials"
import type { SavedLinkExtractionCredentialWrite } from "./saved-link-extraction-credentials"
import {
  createConditionalSavedLinkCommandOperationStatement,
  createNullableColumnEqualityCondition,
  findCompletedSavedLinkOperation,
  findSavedLinkById,
  SAVED_LINK_COLUMNS,
} from "./saved-link-storage"
import { resolveUntitledFolderTitle } from "./saved-link-title"
import {
  applyStorageMutation,
  assertLinkSize,
  byteLength,
  ensureStorageLedger,
  LEDGER_DOMAIN_COLUMNS,
} from "./storage-ledger"

interface SavedLinkExtractionJob {
  id: string
  userId: string
  url: string
  metaJson: string
  title: string | null
  extractionAttempts: number
  leaseExpiresAt: number
}

export interface SavedLinkExtractionClaim extends SavedLinkExtractionJob {
  claimId: string
  dataVersion: number
}

type SavedLinkExtractionAbandonmentEvent =
  | "saved_link_extraction_settlement_abandoned"
  | "saved_link_extraction_requeue_abandoned"

interface SavedLinkExtractionLeaseContext {
  userId: string
  operationId: string
  linkId: string
  leaseExpiresAt: number
}

interface SavedLinkExtractionAbandonmentInput {
  event: SavedLinkExtractionAbandonmentEvent
  context: SavedLinkExtractionLeaseContext
  reason: string
  existingRow: LinkRow | null
}

const logAbandonedSavedLinkExtractionMutation = ({
  event,
  context,
  reason,
  existingRow,
}: SavedLinkExtractionAbandonmentInput): void => {
  console.warn(event, {
    operation: event,
    userId: context.userId,
    operationId: context.operationId,
    linkId: context.linkId,
    expectedLeaseExpiresAt: context.leaseExpiresAt,
    observedState: existingRow?.extraction_state ?? null,
    observedLeaseExpiresAt: existingRow?.extraction_lease_expires_at ?? null,
    reason,
  })
}

const getSavedLinkExtractionLeaseMismatchReason = (
  userId: string,
  existingRow: LinkRow | null
): string => {
  if (!existingRow) {
    return "link_missing"
  }
  if (existingRow.user_id !== userId) {
    return "link_not_owned"
  }
  return "lease_no_longer_active"
}

export const enqueueSavedLinkExtraction = (
  database: D1Database,
  userId: string,
  input: {
    operationId: string
    url: string
    title?: string | undefined
    meta: string
    extractionCredential?: SavedLinkExtractionCredentialWrite | null
    now: number
    realtime?: DurableObjectNamespace
  }
) =>
  createOrUpdateSavedLink(database, userId, {
    ...input,
    extractionState: "queued",
  })

const findNextExtractionCandidate = async (
  database: D1Database,
  now: number,
  linkId?: string
): Promise<LinkRow | null> => {
  const linkFilter = linkId ? "AND id = ?2" : ""
  // Do not filter exhausted attempts here: a crashed settlement must remain
  // claimable so the runner can mark the link failed instead of stranding it.
  const statement = database.prepare(
    `SELECT ${SAVED_LINK_COLUMNS} FROM links
     WHERE (
       (extraction_state = 'queued' AND (extraction_available_at IS NULL OR extraction_available_at <= ?1))
       OR (extraction_state = 'running' AND extraction_lease_expires_at IS NOT NULL AND extraction_lease_expires_at <= ?1)
     )
     ${linkFilter}
     ORDER BY created_at ASC
     LIMIT 1`
  )
  const row = linkId
    ? await statement.bind(now, linkId).first<LinkRow>()
    : await statement.bind(now).first<LinkRow>()
  return row ?? null
}

const toExtractionJob = (
  row: LinkRow,
  claim: Pick<
    SavedLinkExtractionClaim,
    "leaseExpiresAt" | "dataVersion" | "claimId"
  >
): SavedLinkExtractionClaim => ({
  id: row.id,
  userId: row.user_id,
  url: row.url,
  metaJson: row.meta_json,
  title: row.title,
  extractionAttempts: row.extraction_attempts,
  ...claim,
})

const createConditionalLinkStorageStatement = (
  database: D1Database,
  input: {
    userId: string
    linkId: string
    extractionState: LinkRow["extraction_state"]
    extractionAttempts: number
    leaseExpiresAt: number | null
    deltaBytes: number
    now: number
  }
): D1PreparedStatement =>
  database
    .prepare(
      `UPDATE storage_ledgers SET ${LEDGER_DOMAIN_COLUMNS.linkBytes} = ${LEDGER_DOMAIN_COLUMNS.linkBytes} + ?2, total_enforced_bytes = total_enforced_bytes + ?3, updated_at = ?4
       WHERE user_id = ?1
         AND EXISTS (
           SELECT 1 FROM links
           WHERE id = ?5
             AND user_id = ?1
             AND extraction_state = ?6
             AND extraction_attempts = ?7
             AND ${createNullableColumnEqualityCondition("extraction_lease_expires_at", "?8")}
         )`
    )
    .bind(
      input.userId,
      input.deltaBytes,
      input.deltaBytes,
      input.now,
      input.linkId,
      input.extractionState,
      input.extractionAttempts,
      input.leaseExpiresAt
    )

const getCandidateReadinessCondition = (candidate: LinkRow): string =>
  candidate.extraction_state === "queued"
    ? "(extraction_available_at IS NULL OR extraction_available_at <= ?8)"
    : "extraction_lease_expires_at <= ?8"

export const claimNextSavedLinkExtraction = async (
  database: D1Database,
  input: {
    now: number
    linkId?: string
    realtime?: DurableObjectNamespace
  }
): Promise<SavedLinkExtractionClaim | undefined> => {
  const candidate = await findNextExtractionCandidate(
    database,
    input.now,
    input.linkId
  )
  if (!candidate) {
    return undefined
  }

  const nextAttempts = candidate.extraction_attempts + 1
  const leaseExpiresAt = input.now + LINK_EXTRACTION_LEASE_MS
  const nextRow: LinkRow = {
    ...candidate,
    extraction_state: "running",
    extraction_error: null,
    extraction_attempts: nextAttempts,
    extraction_available_at: null,
    extraction_lease_expires_at: leaseExpiresAt,
  }
  const preparation = await ensureStorageLedger(
    database,
    candidate.user_id,
    input.now
  )
  assertLinkSize(byteLength(nextRow))
  const ledgerMutation = applyStorageMutation({
    database,
    preparation,
    plan: {
      domain: "linkBytes",
      currentBytes: byteLength(candidate),
      nextBytes: byteLength(nextRow),
      savedLinkCountDelta: 0,
    },
    now: input.now,
  })
  // Manual retries reset the attempt counter while old ledger entries remain.
  const claimId = crypto.randomUUID()
  const operationId = `link-extraction:claim:${claimId}`
  const { dataVersion, statementResults } = await executeOwnedWrite({
    database,
    userId: candidate.user_id,
    realtime: input.realtime,
    statements: [
      ...preparation.statements,
      database
        .prepare(
          `UPDATE links SET extraction_state = 'running', extraction_error = NULL, extraction_attempts = ?3, extraction_available_at = NULL, extraction_lease_expires_at = ?4, updated_at = ?5
                       WHERE id = ?1
                         AND user_id = ?2
                         AND extraction_state = ?6
                         AND extraction_attempts = ?7
                         AND ${getCandidateReadinessCondition(candidate)}`
        )
        .bind(
          candidate.id,
          candidate.user_id,
          nextAttempts,
          leaseExpiresAt,
          input.now,
          candidate.extraction_state,
          candidate.extraction_attempts,
          input.now
        ),
      createConditionalLinkStorageStatement(database, {
        userId: candidate.user_id,
        linkId: candidate.id,
        extractionState: nextRow.extraction_state,
        extractionAttempts: nextRow.extraction_attempts,
        leaseExpiresAt: nextRow.extraction_lease_expires_at,
        deltaBytes: ledgerMutation.deltaBytes,
        now: input.now,
      }),
      createConditionalSavedLinkCommandOperationStatement(database, {
        userId: candidate.user_id,
        operationId,
        linkId: candidate.id,
        command: "link-extraction-claim",
        now: input.now,
        extractionState: nextRow.extraction_state,
        extractionAttempts: nextRow.extraction_attempts,
        leaseExpiresAt: nextRow.extraction_lease_expires_at,
      }),
    ],
    guard: {
      conditionSql:
        "SELECT 1 FROM links WHERE id = ?2 AND user_id = ?1 AND extraction_state = ?3 AND extraction_attempts = ?4 AND extraction_lease_expires_at = ?5",
      conditionBindings: [
        candidate.id,
        nextRow.extraction_state,
        nextAttempts,
        leaseExpiresAt,
      ],
    },
  })
  const updateResult = statementResults[preparation.statements.length]
  if ((updateResult?.meta.changes ?? 0) === 0) {
    return undefined
  }
  return toExtractionJob(nextRow, { leaseExpiresAt, dataVersion, claimId })
}

interface SettledSavedLinkInput {
  readonly state: "complete" | "failed"
  readonly meta?: MetaData
  readonly extractedLinks?: Array<ExtractedLink>
  readonly error?: string
  readonly debugLogEntry?: LinkDebugLogEntry
  readonly now: number
}

interface CreateSettledLinkRowInput {
  existingRow: LinkRow
  previousMetadata: LinkMetadata
  title: string | null
  input: SettledSavedLinkInput
}

const getSettledSavedLinkTitle = async ({
  database,
  userId,
  existingRow,
  input,
}: {
  database: D1Database
  userId: string
  existingRow: LinkRow
  input: SettledSavedLinkInput
}): Promise<string | null> => {
  if (input.state !== "complete" || !input.meta) {
    return existingRow.title
  }
  const extractedLinks = input.extractedLinks ?? []
  if (isUntitledFolder(existingRow.url, input.meta, extractedLinks)) {
    return resolveUntitledFolderTitle({
      database,
      userId,
      excludedLinkId: existingRow.id,
      extractedLinks,
    })
  }
  return getLinkTitle(existingRow.url, input.meta, extractedLinks)
}

const createSettledLinkRow = ({
  existingRow,
  previousMetadata,
  title,
  input,
}: CreateSettledLinkRowInput): LinkRow => {
  if (input.state === "complete") {
    const debugLog = input.debugLogEntry
      ? appendLinkDebugLog(previousMetadata.debugLog, input.debugLogEntry)
      : undefined
    const metadata = createLinkMetadata({
      meta: input.meta ?? {},
      extractedLinks: input.extractedLinks ?? [],
      previous: previousMetadata,
      debugLog,
    })
    return {
      ...existingRow,
      title,
      meta_json: JSON.stringify(metadata),
      updated_at: input.now,
      extraction_state: "complete",
      extraction_error: null,
      extraction_available_at: null,
      extraction_lease_expires_at: null,
    }
  }
  // A failure can still identify the Plugin that recognized the URL, such as
  // one that needs credentials; keeping it lets the Saved link offer setup.
  const failedMetadata: LinkMetadata = input.meta
    ? {
        ...previousMetadata,
        source: createLinkMetadata({
          meta: input.meta,
          previous: previousMetadata,
        }).source,
      }
    : { ...previousMetadata }
  if (input.debugLogEntry) {
    failedMetadata.debugLog = appendLinkDebugLog(
      previousMetadata.debugLog,
      input.debugLogEntry
    )
  }
  return {
    ...existingRow,
    meta_json: JSON.stringify(failedMetadata),
    updated_at: input.now,
    extraction_state: "failed",
    extraction_error: input.error ?? "Unable to load links.",
    extraction_available_at: null,
    extraction_lease_expires_at: null,
  }
}

export const settleSavedLinkExtraction = async (
  database: D1Database,
  userId: string,
  input: {
    operationId: string
    id: string
    leaseExpiresAt: number
    state: "complete" | "failed"
    meta?: MetaData
    extractedLinks?: Array<ExtractedLink>
    error?: string
    debugLogEntry?: LinkDebugLogEntry
    now: number
    realtime?: DurableObjectNamespace
  }
): Promise<SavedLinkMutationResult> => {
  const completedOperation = await findCompletedSavedLinkOperation(
    database,
    userId,
    input.operationId
  )
  if (completedOperation) {
    return {
      success: true,
      replayed: true,
      dataVersion: await getDataVersion(database, userId),
    }
  }
  const existingRow = await findSavedLinkById(database, input.id)
  const settlementContext: SavedLinkExtractionLeaseContext = {
    userId,
    operationId: input.operationId,
    linkId: input.id,
    leaseExpiresAt: input.leaseExpiresAt,
  }
  if (
    !existingRow ||
    existingRow.user_id !== userId ||
    existingRow.extraction_state !== "running" ||
    existingRow.extraction_lease_expires_at !== input.leaseExpiresAt
  ) {
    logAbandonedSavedLinkExtractionMutation({
      event: "saved_link_extraction_settlement_abandoned",
      context: settlementContext,
      reason: getSavedLinkExtractionLeaseMismatchReason(userId, existingRow),
      existingRow,
    })
    return {
      success: false,
      replayed: false,
      dataVersion: await getDataVersion(database, userId),
    }
  }

  const previousMetadata = parseCanonicalLinkMetadataJson(existingRow.meta_json)
  const nextRow = createSettledLinkRow({
    existingRow,
    previousMetadata,
    title: await getSettledSavedLinkTitle({
      database,
      userId,
      existingRow,
      input,
    }),
    input,
  })

  const preparation = await ensureStorageLedger(database, userId, input.now)
  assertLinkSize(byteLength(nextRow))
  const ledgerMutation = applyStorageMutation({
    database,
    preparation,
    plan: {
      domain: "linkBytes",
      currentBytes: byteLength(existingRow),
      nextBytes: byteLength(nextRow),
      savedLinkCountDelta: 0,
    },
    now: input.now,
  })
  const credentialCleanupStatement =
    createConditionalDeleteSavedLinkExtractionCredentialStatement({
      database,
      userId,
      linkId: nextRow.id,
      operationId: input.operationId,
      targetUrl: nextRow.url,
      expectedLink: {
        url: nextRow.url,
        extractionState: nextRow.extraction_state,
        extractionAttempts: nextRow.extraction_attempts,
        extractionLeaseExpiresAt: nextRow.extraction_lease_expires_at,
        updatedAt: nextRow.updated_at,
        metaJson: nextRow.meta_json,
      },
    })
  const { dataVersion, statementResults } = await executeOwnedWrite({
    database,
    userId,
    realtime: input.realtime,
    statements: [
      ...preparation.statements,
      database
        .prepare(
          "UPDATE links SET title = ?3, meta_json = ?4, updated_at = ?5, extraction_state = ?6, extraction_error = ?7, extraction_available_at = NULL, extraction_lease_expires_at = NULL WHERE id = ?1 AND user_id = ?2 AND extraction_state = 'running' AND extraction_attempts = ?8 AND extraction_lease_expires_at = ?9"
        )
        .bind(
          nextRow.id,
          userId,
          nextRow.title,
          nextRow.meta_json,
          nextRow.updated_at,
          nextRow.extraction_state,
          nextRow.extraction_error,
          existingRow.extraction_attempts,
          input.leaseExpiresAt
        ),
      createConditionalLinkStorageStatement(database, {
        userId,
        linkId: nextRow.id,
        extractionState: nextRow.extraction_state,
        extractionAttempts: nextRow.extraction_attempts,
        leaseExpiresAt: nextRow.extraction_lease_expires_at,
        deltaBytes: ledgerMutation.deltaBytes,
        now: input.now,
      }),
      createConditionalSavedLinkCommandOperationStatement(database, {
        userId,
        operationId: input.operationId,
        linkId: nextRow.id,
        command: "link-extraction-settle",
        now: input.now,
        extractionState: nextRow.extraction_state,
        extractionAttempts: nextRow.extraction_attempts,
        leaseExpiresAt: nextRow.extraction_lease_expires_at,
      }),
      credentialCleanupStatement,
    ],
    guard: {
      conditionSql:
        "SELECT 1 FROM links WHERE id = ?2 AND user_id = ?1 AND extraction_state = ?3 AND extraction_attempts = ?4 AND extraction_lease_expires_at IS NULL",
      conditionBindings: [
        nextRow.id,
        nextRow.extraction_state,
        existingRow.extraction_attempts,
      ],
    },
  })
  const updateResult = statementResults[preparation.statements.length]
  const settlementSucceeded = (updateResult?.meta.changes ?? 0) > 0
  if (!settlementSucceeded) {
    logAbandonedSavedLinkExtractionMutation({
      event: "saved_link_extraction_settlement_abandoned",
      context: settlementContext,
      reason: "lease_lost_during_settlement",
      existingRow,
    })
  }
  return {
    success: settlementSucceeded,
    replayed: false,
    dataVersion,
  }
}

export const requeuePendingSavedLinkExtraction = async (
  database: D1Database,
  userId: string,
  input: {
    operationId: string
    id: string
    leaseExpiresAt: number
    retryAfterSeconds: number
    debugLogEntry?: LinkDebugLogEntry
    now: number
    realtime?: DurableObjectNamespace
  }
): Promise<SavedLinkMutationResult> => {
  const existingRow = await findSavedLinkById(database, input.id)
  const requeueContext: SavedLinkExtractionLeaseContext = {
    userId,
    operationId: input.operationId,
    linkId: input.id,
    leaseExpiresAt: input.leaseExpiresAt,
  }
  if (
    !existingRow ||
    existingRow.user_id !== userId ||
    existingRow.extraction_state !== "running" ||
    existingRow.extraction_lease_expires_at !== input.leaseExpiresAt
  ) {
    logAbandonedSavedLinkExtractionMutation({
      event: "saved_link_extraction_requeue_abandoned",
      context: requeueContext,
      reason: getSavedLinkExtractionLeaseMismatchReason(userId, existingRow),
      existingRow,
    })
    return {
      success: false,
      replayed: false,
      dataVersion: await getDataVersion(database, userId),
    }
  }
  const retryDelayMs =
    Math.min(
      Math.max(input.retryAfterSeconds, 1),
      LINK_EXTRACTION_MAX_PENDING_RETRY_SECONDS
    ) * 1000
  const previousMetadata = parseCanonicalLinkMetadataJson(existingRow.meta_json)
  const metadata: LinkMetadata = {
    ...previousMetadata,
  }
  if (input.debugLogEntry) {
    metadata.debugLog = appendLinkDebugLog(
      previousMetadata.debugLog,
      input.debugLogEntry
    )
  }
  const nextRow: LinkRow = {
    ...existingRow,
    meta_json: JSON.stringify(metadata),
    updated_at: input.now,
    extraction_state: "queued",
    extraction_error: null,
    extraction_available_at: input.now + retryDelayMs,
    extraction_lease_expires_at: null,
  }
  const preparation = await ensureStorageLedger(database, userId, input.now)
  assertLinkSize(byteLength(nextRow))
  const ledgerMutation = applyStorageMutation({
    database,
    preparation,
    plan: {
      domain: "linkBytes",
      currentBytes: byteLength(existingRow),
      nextBytes: byteLength(nextRow),
      savedLinkCountDelta: 0,
    },
    now: input.now,
  })
  const { dataVersion, changed } = await executeOwnedWrite({
    database,
    userId,
    realtime: input.realtime,
    statements: [
      ...preparation.statements,
      database
        .prepare(
          "UPDATE links SET extraction_state = 'queued', extraction_error = NULL, extraction_available_at = ?3, extraction_lease_expires_at = NULL, updated_at = ?4 WHERE id = ?1 AND user_id = ?2 AND extraction_state = 'running' AND extraction_lease_expires_at = ?5"
        )
        .bind(
          nextRow.id,
          userId,
          nextRow.extraction_available_at,
          input.now,
          input.leaseExpiresAt
        ),
      createConditionalLinkStorageStatement(database, {
        userId,
        linkId: nextRow.id,
        extractionState: nextRow.extraction_state,
        extractionAttempts: nextRow.extraction_attempts,
        leaseExpiresAt: nextRow.extraction_lease_expires_at,
        deltaBytes: ledgerMutation.deltaBytes,
        now: input.now,
      }),
      createConditionalSavedLinkCommandOperationStatement(database, {
        userId,
        operationId: input.operationId,
        linkId: nextRow.id,
        command: "link-extraction-pending",
        now: input.now,
        extractionState: nextRow.extraction_state,
        extractionAttempts: nextRow.extraction_attempts,
        leaseExpiresAt: nextRow.extraction_lease_expires_at,
      }),
    ],
    guard: {
      conditionSql:
        "SELECT 1 FROM links WHERE id = ?2 AND user_id = ?1 AND extraction_state = ?3 AND extraction_attempts = ?4 AND extraction_available_at = ?5 AND extraction_lease_expires_at IS NULL",
      conditionBindings: [
        nextRow.id,
        nextRow.extraction_state,
        nextRow.extraction_attempts,
        nextRow.extraction_available_at,
      ],
    },
  })
  if (!changed) {
    const observedRow = await findSavedLinkById(database, input.id)
    logAbandonedSavedLinkExtractionMutation({
      event: "saved_link_extraction_requeue_abandoned",
      context: requeueContext,
      reason: "lease_lost_during_requeue",
      existingRow: observedRow,
    })
  }
  return { success: changed, replayed: false, dataVersion }
}

interface SavedLinkExtractionFailure {
  readonly message: string
  readonly url?: string
  readonly detail?: string
  readonly status?: number
}

const EXPIRED_LINK_HINT =
  "This link may have expired. Save it again from the source."
const UNSUPPORTED_URL_MESSAGE = "The URL does not point at playable media."

// Direct-media presigned links use provider-specific signatures or generic
// token names. Only use this heuristic for upstream 400/403 responses, after
// explicit source-auth errors have been classified.
const SIGNED_URL_PARAMETERS = [
  "Expires",
  "X-Amz-Expires",
  "X-Amz-Signature",
  "X-Goog-Expires",
  "X-Goog-Signature",
  "authkey",
  "se",
  "sig",
  "token",
] as const

const isSignedUrl = (url: string | undefined): boolean => {
  if (!url) {
    return false
  }
  try {
    const { searchParams } = new URL(url)
    return SIGNED_URL_PARAMETERS.some((parameter) =>
      searchParams.has(parameter)
    )
  } catch {
    return false
  }
}

export const getSavedLinkQueueError = (
  error: SavedLinkExtractionFailure
): string => {
  const errorMessage = error.message.toLowerCase()
  if (
    [
      "AUTH_REQUIRED",
      "AUTH_INVALID",
      "PASSWORD_REQUIRED",
      "INVALID_PASSWORD",
    ].includes(error.message) ||
    errorMessage.includes("credential") ||
    errorMessage.includes("plugin") ||
    errorMessage.includes("configuration") ||
    errorMessage.includes("sign in")
  ) {
    return "Set up this source to load the link."
  }
  if (
    error.message === "NODE_EXPIRED" ||
    error.status === 410 ||
    ((error.status === 400 || error.status === 403) && isSignedUrl(error.url))
  ) {
    return EXPIRED_LINK_HINT
  }
  if (error.message === "UNSUPPORTED_URL") {
    return UNSUPPORTED_URL_MESSAGE
  }
  return "Unable to load links."
}
