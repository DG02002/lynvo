import { DAY_MS } from "~shared/constants"
import type { LynvoUsageSnapshot } from "~shared/usage-contracts"

import type { AccountStore } from "./account-store"
import { failure } from "./failure"

export const DAILY_METRIC_ID = "lynvo-plugin-server-operations"
export const MONTHLY_METRIC_ID = "lynvo-plugin-server-extractions"
export const USER_DAILY_LIMIT = 30
export const USER_MONTHLY_LIMIT = 200

const RESERVATION_LEASE_MS = 5 * 60 * 1000
const KEEP_RESERVATIONS_MS = 2 * DAY_MS

const dayPeriod = (now: number) => {
  const key = new Date(now).toISOString().slice(0, 10)
  return { key, resetsAt: Date.parse(key) + DAY_MS }
}

const monthPeriod = (now: number) => {
  const date = new Date(now)
  return {
    key: date.toISOString().slice(0, 7),
    resetsAt: Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1),
  }
}

const limitFailure = (message: string, resetsAt: number, now: number) =>
  failure(
    "UsageLimitError",
    message,
    Math.max(1, Math.ceil((resetsAt - now) / 1000))
  )

interface ReservationRow {
  readonly [column: string]: SqlStorageValue
  readonly day_period: string
  readonly month_period: string
  readonly state: "reserved" | "consumed" | "released"
}

export class ManagedUsage {
  private readonly store: AccountStore

  constructor(store: AccountStore) {
    this.store = store
  }

  reserve = (operationId: string): void => {
    this.store.storage.transactionSync(() => {
      const now = this.store.now()
      this.releaseExpired(now)
      const previous = this.find(operationId)
      if (previous && previous.state !== "released") {
        return
      }
      const day = dayPeriod(now)
      const month = monthPeriod(now)
      if (this.used(DAILY_METRIC_ID, day.key) >= USER_DAILY_LIMIT) {
        throw limitFailure(
          "Daily Lynvo Plugin extraction limit reached.",
          day.resetsAt,
          now
        )
      }
      if (this.used(MONTHLY_METRIC_ID, month.key) >= USER_MONTHLY_LIMIT) {
        throw limitFailure(
          "Monthly Lynvo Plugin extraction limit reached.",
          month.resetsAt,
          now
        )
      }
      this.add(DAILY_METRIC_ID, day.key, 1)
      this.add(MONTHLY_METRIC_ID, month.key, 1)
      this.store.sql.exec(
        "INSERT OR REPLACE INTO quota_reservations (op_id, day_period, month_period, state, expires_at) VALUES (?, ?, ?, 'reserved', ?)",
        operationId,
        day.key,
        month.key,
        now + RESERVATION_LEASE_MS
      )
    })
  }

  settle = (operationId: string, succeeded: boolean): void => {
    this.store.storage.transactionSync(() => {
      const reservation = this.find(operationId)
      if (reservation?.state !== "reserved") {
        return
      }
      if (!succeeded) {
        this.refund(reservation)
      }
      this.store.sql.exec(
        "UPDATE quota_reservations SET state = ? WHERE op_id = ?",
        succeeded ? "consumed" : "released",
        operationId
      )
    })
  }

  snapshot = (): LynvoUsageSnapshot => {
    const now = this.store.now()
    const day = dayPeriod(now)
    const month = monthPeriod(now)
    return {
      metrics: [
        {
          id: DAILY_METRIC_ID,
          label: "Daily Lynvo Plugin extractions",
          used: this.used(DAILY_METRIC_ID, day.key),
          limit: USER_DAILY_LIMIT,
          unit: "extractions",
          period: "daily",
          resetsAt: new Date(day.resetsAt).toISOString(),
        },
        {
          id: MONTHLY_METRIC_ID,
          label: "Lynvo Plugin extractions",
          used: this.used(MONTHLY_METRIC_ID, month.key),
          limit: USER_MONTHLY_LIMIT,
          unit: "extractions",
          period: "monthly",
          resetsAt: new Date(month.resetsAt).toISOString(),
        },
      ],
    }
  }

  setForSeed = (used: number): void => {
    const now = this.store.now()
    this.store.storage.transactionSync(() => {
      this.store.sql.exec("DELETE FROM quota_reservations")
      this.store.sql.exec("DELETE FROM user_quota")
      this.add(DAILY_METRIC_ID, dayPeriod(now).key, used)
      this.add(MONTHLY_METRIC_ID, monthPeriod(now).key, used)
    })
  }

  private releaseExpired = (now: number): void => {
    const abandoned = this.store.sql
      .exec<ReservationRow & { op_id: string }>(
        "SELECT * FROM quota_reservations WHERE state = 'reserved' AND expires_at <= ?",
        now
      )
      .toArray()
    for (const reservation of abandoned) {
      this.refund(reservation)
      this.store.sql.exec(
        "UPDATE quota_reservations SET state = 'released' WHERE op_id = ?",
        reservation.op_id
      )
    }
    this.store.sql.exec(
      "DELETE FROM quota_reservations WHERE state <> 'reserved' AND expires_at < ?",
      now - KEEP_RESERVATIONS_MS
    )
  }

  private refund = (reservation: ReservationRow): void => {
    this.add(DAILY_METRIC_ID, reservation.day_period, -1)
    this.add(MONTHLY_METRIC_ID, reservation.month_period, -1)
  }

  private find = (operationId: string): ReservationRow | undefined =>
    this.store.sql
      .exec<ReservationRow>(
        "SELECT * FROM quota_reservations WHERE op_id = ?",
        operationId
      )
      .toArray()[0]

  private used = (metricId: string, periodId: string): number =>
    this.store.sql
      .exec<{ used: number }>(
        "SELECT used FROM user_quota WHERE metric_id = ? AND period_id = ?",
        metricId,
        periodId
      )
      .toArray()[0]?.used ?? 0

  private add = (metricId: string, periodId: string, amount: number): void => {
    this.store.sql.exec(
      `INSERT INTO user_quota (metric_id, period_id, used) VALUES (?1, ?2, max(0, ?3))
       ON CONFLICT (metric_id, period_id) DO UPDATE SET used = max(0, used + ?3)`,
      metricId,
      periodId,
      amount
    )
  }
}
