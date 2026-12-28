import type { UsageResponse } from "@dg02002/lynvo-plugin-server-protocol"
import { DurableObject, exports } from "cloudflare:workers"

import {
  GLOBAL_DAILY_OPERATION_LIMIT,
  MILLISECONDS_PER_DAY,
  USAGE_RESERVATION_LEASE_MS,
  USAGE_RESERVATION_SETTLEMENT_GRACE_MS,
  USAGE_LIMITER_NAME,
  MILLISECONDS_PER_SECOND,
} from "./constants"

interface UsageCounterRow {
  [column: string]: SqlStorageValue
  used: number
}

export interface UsageReservationResult {
  reserved: boolean
  periodKey: string
  reservationId: string | null
  inFlight?: boolean
  retryAfterSeconds?: number
}

interface UsageReservationRow {
  [column: string]: SqlStorageValue
  reservation_id: string
  period_key: string
  status: string
  expires_at: number
}

interface UsagePendingCountRow {
  [column: string]: SqlStorageValue
  pending: number
}

const currentPeriodKey = (timestampMs: number): string =>
  new Date(timestampMs).toISOString().slice(0, 10)

const nextResetAtMs = (timestampMs: number): number => {
  const currentDate = new Date(timestampMs)
  return Date.UTC(
    currentDate.getUTCFullYear(),
    currentDate.getUTCMonth(),
    currentDate.getUTCDate() + 1
  )
}

const nextResetAt = (timestampMs: number): string =>
  new Date(nextResetAtMs(timestampMs)).toISOString()

const secondsUntilReset = (timestampMs: number): number =>
  Math.ceil(
    (nextResetAtMs(timestampMs) - timestampMs) / MILLISECONDS_PER_SECOND
  )

export class LynvoPluginServerUsageLimiter extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS usage_operations(operation_key TEXT PRIMARY KEY,reservation_id TEXT UNIQUE NOT NULL,period_key TEXT NOT NULL, completed INTEGER NOT NULL DEFAULT 0)"
    )
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS usage_counters (period_key TEXT PRIMARY KEY, used INTEGER NOT NULL)"
    )
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS usage_reservations (reservation_id TEXT PRIMARY KEY, period_key TEXT NOT NULL, status TEXT NOT NULL, expires_at INTEGER NOT NULL)"
    )
    this.ctx.storage.sql.exec(
      "CREATE INDEX IF NOT EXISTS usage_reservations_pending_expiry ON usage_reservations(status, expires_at)"
    )
  }

  private getUsed(periodKey: string): number {
    const [row] = this.ctx.storage.sql
      .exec<UsageCounterRow>(
        "SELECT used FROM usage_counters WHERE period_key = ?",
        periodKey
      )
      .toArray()
    const [pendingRow] = this.ctx.storage.sql
      .exec<UsagePendingCountRow>(
        "SELECT COUNT(*) AS pending FROM usage_reservations WHERE period_key = ? AND status IN ('pending', 'expired')",
        periodKey
      )
      .toArray()
    return (row?.used ?? 0) + (pendingRow?.pending ?? 0)
  }

  async reserve(
    timestampMs = Date.now(),
    operationId?: string
  ): Promise<UsageReservationResult> {
    const result = this.ctx.storage.transactionSync(() =>
      this.reservePeriod(
        currentPeriodKey(timestampMs),
        timestampMs,
        operationId
      )
    )
    if (result.reserved) {
      await this.scheduleNextAlarm()
    }
    return result
  }

  private reservePeriod(
    periodKey: string,
    timestampMs: number,
    operationId?: string
  ): UsageReservationResult {
    const key = operationId && `${periodKey}:${operationId}`
    if (key) {
      const [prior] = this.ctx.storage.sql
        .exec<{ reservation_id: string; completed: number }>(
          "SELECT reservation_id,completed FROM usage_operations WHERE operation_key = ?",
          key
        )
        .toArray()
      if (prior?.completed === 0) {
        return {
          reserved: false,
          periodKey,
          reservationId: null,
          inFlight: true,
          retryAfterSeconds: 1,
        }
      }
      if (prior) {
        return {
          reserved: true,
          periodKey,
          reservationId: prior.reservation_id,
        }
      }
    }
    const used = this.getUsed(periodKey)
    if (used >= GLOBAL_DAILY_OPERATION_LIMIT) {
      return {
        reserved: false,
        periodKey,
        reservationId: null,
        retryAfterSeconds: secondsUntilReset(timestampMs),
      }
    }
    const reservationId = crypto.randomUUID()
    this.ctx.storage.sql.exec(
      "INSERT INTO usage_reservations (reservation_id, period_key, status, expires_at) VALUES (?, ?, 'pending', ?)",
      reservationId,
      periodKey,
      timestampMs + USAGE_RESERVATION_LEASE_MS
    )
    if (key) {
      this.ctx.storage.sql.exec(
        "INSERT INTO usage_operations(operation_key,reservation_id,period_key) VALUES(?,?,?)",
        key,
        reservationId,
        periodKey
      )
    }
    return { reserved: true, periodKey, reservationId }
  }

  settle(reservationId: string, succeeded: boolean): void {
    this.ctx.storage.transactionSync(() => {
      const [reservation] = this.ctx.storage.sql
        .exec<UsageReservationRow>(
          "SELECT reservation_id, period_key, status, expires_at FROM usage_reservations WHERE reservation_id = ?",
          reservationId
        )
        .toArray()
      if (
        !reservation ||
        (reservation.status !== "pending" && reservation.status !== "expired")
      ) {
        return
      }
      if (succeeded) {
        this.ctx.storage.sql.exec(
          "UPDATE usage_operations SET completed=1 WHERE reservation_id=?",
          reservationId
        )
        this.ctx.storage.sql.exec(
          "INSERT INTO usage_counters (period_key, used) VALUES (?, 1) ON CONFLICT(period_key) DO UPDATE SET used = used + 1",
          reservation.period_key
        )
      } else {
        this.ctx.storage.sql.exec(
          "DELETE FROM usage_operations WHERE reservation_id=?",
          reservationId
        )
      }
      this.ctx.storage.sql.exec(
        "DELETE FROM usage_reservations WHERE reservation_id = ?",
        reservationId
      )
    })
  }

  private scheduleNextAlarm = async (): Promise<void> => {
    const [next] = this.ctx.storage.sql
      .exec<UsageReservationRow>(
        "SELECT reservation_id, period_key, status, expires_at FROM usage_reservations WHERE status IN ('pending', 'expired') ORDER BY expires_at ASC LIMIT 1"
      )
      .toArray()
    if (next) {
      const currentAlarm = await this.ctx.storage.getAlarm()
      if (currentAlarm === null || next.expires_at < currentAlarm) {
        await this.ctx.storage.setAlarm(next.expires_at)
      }
    }
  }

  override async alarm(): Promise<void> {
    const timestampMs = Date.now()
    this.ctx.storage.sql.exec(
      "UPDATE usage_reservations SET status = 'expired', expires_at = ? WHERE status = 'pending' AND expires_at <= ?",
      timestampMs + USAGE_RESERVATION_SETTLEMENT_GRACE_MS,
      timestampMs
    )
    this.ctx.storage.sql.exec(
      "DELETE FROM usage_reservations WHERE status IN ('failed','succeeded') OR (status = 'expired' AND expires_at <= ?)",
      timestampMs
    )
    this.ctx.storage.sql.exec(
      "DELETE FROM usage_operations WHERE period_key < ? OR (completed=0 AND reservation_id NOT IN (SELECT reservation_id FROM usage_reservations))",
      currentPeriodKey(timestampMs)
    )
    this.ctx.storage.sql.exec(
      "DELETE FROM usage_counters WHERE period_key < ?",
      currentPeriodKey(timestampMs - MILLISECONDS_PER_DAY)
    )
    await this.scheduleNextAlarm()
  }

  usage(timestampMs = Date.now()): UsageResponse {
    const periodKey = currentPeriodKey(timestampMs)
    const usage: UsageResponse = {
      metrics: [
        {
          id: "lynvo-plugin-server-operations",
          label: "Lynvo Plugin Server operations",
          used: this.getUsed(periodKey),
          limit: GLOBAL_DAILY_OPERATION_LIMIT,
          unit: "operations",
          period: "daily",
          resetsAt: nextResetAt(timestampMs),
        },
      ],
    }
    return usage
  }
}

const getUsageLimiterStub = () =>
  exports.LynvoPluginServerUsageLimiter.getByName(USAGE_LIMITER_NAME)

export const reserveUsage = (operationId?: string) =>
  getUsageLimiterStub().reserve(Date.now(), operationId)

export const settleUsage = async (
  succeeded: boolean,
  reservationId: string
): Promise<void> => {
  await getUsageLimiterStub().settle(reservationId, succeeded)
}

export const readUsage = (): Promise<UsageResponse> =>
  getUsageLimiterStub().usage()

export const usagePeriodForTesting = {
  currentPeriodKey,
  millisecondsPerDay: MILLISECONDS_PER_DAY,
}
