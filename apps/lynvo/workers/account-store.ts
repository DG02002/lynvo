import type { SyncOp, SyncState } from "~shared/realtime-messages"

import { readMeta, writeMeta } from "./account-schema"
import { changeLibrary } from "./library-storage"

const SYNC_LOG_VERSIONS = 200
const SYNC_LOG_BYTES = 1024 * 1024
const SYNC_OP_BYTES = 256 * 1024
const RECENT_OPERATIONS = 200

const PRUNE_SYNC_LOG = `DELETE FROM sync_log WHERE version < (
  SELECT min(version) FROM (
    SELECT version, sum(octet_length(op_json)) OVER (ORDER BY version DESC) AS total
    FROM sync_log ORDER BY version DESC LIMIT ${SYNC_LOG_VERSIONS}
  ) WHERE total <= ${SYNC_LOG_BYTES}
)`

export interface SyncDelta {
  readonly fromVersion: number
  readonly version: number
  readonly op: SyncOp
}

export interface Change<Result> {
  readonly op?: SyncOp
  readonly result: Result
}

export interface Versioned<Result> {
  readonly dataVersion: number
  readonly result: Result
}

const fitsInLog = (op: SyncOp): boolean =>
  new TextEncoder().encode(JSON.stringify(op)).byteLength <= SYNC_OP_BYTES

const toLoggedOp = (op: SyncOp): SyncOp => {
  if (fitsInLog(op)) {
    return op
  }
  const smaller: SyncOp =
    op.kind === "links" ? { ...op, fileChange: undefined } : op
  return fitsInLog(smaller) ? smaller : { kind: "resync" }
}

const isResync = (op: SyncOp): boolean => op.kind === "resync"

export class AccountStore {
  readonly storage: DurableObjectStorage
  readonly now: () => number
  private readonly publish: (delta: SyncDelta) => void

  constructor(
    storage: DurableObjectStorage,
    now: () => number,
    publish: (delta: SyncDelta) => void
  ) {
    this.storage = storage
    this.now = now
    this.publish = publish
  }

  get sql(): SqlStorage {
    return this.storage.sql
  }

  get userId(): string {
    const userId = readMeta(this.sql, "user_id")
    if (!userId) {
      throw new Error("The account is not ready.")
    }
    return userId
  }

  readVersion = (): number => Number(readMeta(this.sql, "data_version") ?? 1)

  mutate = <Result>(
    change: () => Change<Result>,
    headroomBytes?: number
  ): Versioned<Result> => {
    const applyChange = () => {
      const { op, result } = change()
      const fromVersion = this.readVersion()
      return op
        ? { result, delta: this.record(fromVersion, op), fromVersion }
        : { result, delta: undefined, fromVersion }
    }
    const outcome = changeLibrary(this.storage, applyChange, headroomBytes)
    if (outcome.delta) {
      this.publish(outcome.delta)
    }
    return {
      result: outcome.result,
      dataVersion: outcome.delta?.version ?? outcome.fromVersion,
    }
  }

  mutateOnce = <Result extends object>(
    operationId: string,
    change: () => Change<Result>,
    headroomBytes?: number
  ): Versioned<Result> & { readonly replayed: boolean } => {
    const [previous] = this.sql
      .exec<{ result_json: string }>(
        "SELECT result_json FROM recent_operations WHERE op_id = ?",
        operationId
      )
      .toArray()
    if (previous) {
      return {
        replayed: true,
        dataVersion: this.readVersion(),
        result: JSON.parse(previous.result_json) as Result,
      }
    }
    const outcome = this.mutate(() => {
      const changed = change()
      this.sql.exec(
        "INSERT INTO recent_operations (op_id, result_json, created_at) VALUES (?, ?, ?)",
        operationId,
        JSON.stringify(changed.result),
        this.now()
      )
      this.sql.exec(
        `DELETE FROM recent_operations WHERE rowid <= (SELECT max(rowid) FROM recent_operations) - ${RECENT_OPERATIONS}`
      )
      return changed
    }, headroomBytes)
    return Object.assign(outcome, { replayed: false })
  }

  syncSince = (sinceVersion: number | undefined): SyncState => {
    const version = this.readVersion()
    if (sinceVersion === version) {
      return { kind: "up_to_date", version }
    }
    const fromVersion = sinceVersion ?? 0
    const ops = this.sql
      .exec<{ op_json: string }>(
        "SELECT op_json FROM sync_log WHERE version > ? ORDER BY version",
        fromVersion
      )
      .toArray()
      .map((row) => JSON.parse(row.op_json) as SyncOp)
    return {
      kind: "delta",
      fromVersion,
      version,
      ops:
        ops.length === version - fromVersion && !ops.some(isResync)
          ? ops
          : [{ kind: "resync" }],
    }
  }

  private record = (fromVersion: number, requested: SyncOp): SyncDelta => {
    const version = fromVersion + 1
    const op = toLoggedOp(requested)
    writeMeta(this.sql, "data_version", version)
    this.sql.exec(
      "INSERT INTO sync_log (version, op_json, created_at) VALUES (?, ?, ?)",
      version,
      JSON.stringify(op),
      this.now()
    )
    this.sql.exec(PRUNE_SYNC_LOG)
    return { fromVersion, version, op }
  }
}
