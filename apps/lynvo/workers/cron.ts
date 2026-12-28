import {
  enrichEvent,
  withWideEvent,
} from "@dg02002/lynvo-plugin-server-protocol/wide-event"

import { MANIFEST_REFRESH_MS, MANIFEST_RETRY_MS } from "./plugin-servers"
import { finishErasure } from "./sessions"
import type { AccountRooms } from "./sessions"

type CronRooms = Pick<AccountRooms, "getByName">

const HOURLY_CRON = "9 * * * *"
const MIGRATIONS_PER_RUN = 25
const REFRESHES_PER_RUN = 50
const ERASURES_PER_RUN = 25
const ROWS_PER_PRUNE = 1000

const PRUNE_EXPIRED_SESSIONS =
  "DELETE FROM sessions WHERE rowid IN (SELECT rowid FROM sessions WHERE expires_at <= ?1 LIMIT ?2)"
const PRUNE_REVOKED_SESSIONS =
  "DELETE FROM sessions WHERE rowid IN (SELECT rowid FROM sessions WHERE revoked_at IS NOT NULL AND revoked_at <= ?1 LIMIT ?2)"
const PRUNE_DEVICE_CODES =
  "DELETE FROM device_codes WHERE rowid IN (SELECT rowid FROM device_codes WHERE expires_at <= ?1 LIMIT ?2)"

const countFailures = (results: ReadonlyArray<PromiseSettledResult<unknown>>) =>
  results.filter(({ status }) => status === "rejected").length

const refreshServers = async (
  database: D1Database,
  rooms: CronRooms,
  now: number
) => {
  const { results } = await database
    .prepare(
      `SELECT server_id, user_id FROM custom_server_refresh_index
       WHERE next_refresh_at <= ?1 ORDER BY next_refresh_at LIMIT ?2`
    )
    .bind(now, REFRESHES_PER_RUN)
    .all<{ server_id: string; user_id: string }>()
  const settled = await Promise.allSettled(
    results.map(async ({ server_id: serverId, user_id: userId }) => {
      const outcome = await rooms
        .getByName(userId)
        .refreshPluginServer(userId, serverId)
        .catch(() => "down" as const)
      const statement =
        outcome === "missing"
          ? database
              .prepare(
                "DELETE FROM custom_server_refresh_index WHERE server_id = ?1"
              )
              .bind(serverId)
          : database
              .prepare(
                "UPDATE custom_server_refresh_index SET next_refresh_at = ?2 WHERE server_id = ?1"
              )
              .bind(
                serverId,
                now +
                  (outcome === "down" ? MANIFEST_RETRY_MS : MANIFEST_REFRESH_MS)
              )
      await statement.run()
    })
  )
  return { refreshed: results.length, refreshFailures: countFailures(settled) }
}

const moveAccounts = async (database: D1Database, rooms: CronRooms) => {
  const { results } = await database
    .prepare("SELECT id FROM users WHERE do_migrated_at IS NULL LIMIT ?1")
    .bind(MIGRATIONS_PER_RUN)
    .all<{ id: string }>()
  const settled = await Promise.allSettled(
    results.map(({ id }) => rooms.getByName(id).ensureHydrated(id))
  )
  return { moved: results.length, moveFailures: countFailures(settled) }
}

const retryErasures = async (
  database: D1Database,
  rooms: CronRooms,
  now: number
) => {
  const { results } = await database
    .prepare(
      "SELECT user_id FROM pending_erasures WHERE requested_at <= ?1 ORDER BY requested_at LIMIT ?2"
    )
    .bind(now, ERASURES_PER_RUN)
    .all<{ user_id: string }>()
  const settled = await Promise.allSettled(
    results.map((row) => finishErasure(database, rooms, row.user_id))
  )
  return { erased: results.length, eraseFailures: countFailures(settled) }
}

const pruneAuthData = async (database: D1Database, now: number) => {
  const pruned = await database.batch(
    [PRUNE_EXPIRED_SESSIONS, PRUNE_REVOKED_SESSIONS, PRUNE_DEVICE_CODES].map(
      (sql) => database.prepare(sql).bind(now, ROWS_PER_PRUNE)
    )
  )
  return {
    pruned: pruned.reduce((total, { meta }) => total + meta.changes, 0),
  }
}

const runHourly = async (
  database: D1Database,
  namespace: AccountRooms,
  now: number
): Promise<void> => {
  const rooms: CronRooms = {
    getByName: (userId) =>
      namespace.getByName(userId, { locationHint: "apac" }),
  }
  const jobs = await Promise.allSettled([
    refreshServers(database, rooms, now),
    moveAccounts(database, rooms),
    retryErasures(database, rooms, now),
  ])
  for (const job of jobs) {
    if (job.status === "fulfilled") {
      enrichEvent(job.value)
    }
  }
  if (countFailures(jobs) > 0) {
    throw new Error("An hourly job failed")
  }
}

export const runScheduled = async (
  controller: Pick<ScheduledController, "cron" | "scheduledTime">,
  env: Env,
  rooms: AccountRooms
): Promise<void> => {
  await withWideEvent(
    {
      event: "cron.run",
      requestId: crypto.randomUUID(),
      service: "lynvo",
      route: controller.cron,
      versionId: env.CF_VERSION_METADATA.id,
    },
    { sampleRate: 1 },
    async () => {
      if (controller.cron === HOURLY_CRON) {
        await runHourly(env.DB, rooms, controller.scheduledTime)
      } else {
        enrichEvent(await pruneAuthData(env.DB, controller.scheduledTime))
      }
    }
  )
}
