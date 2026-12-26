import type { UserSessionList } from "~/lib/api-contracts"

import type { SessionToken } from "./auth"
import { failure } from "./failure"
import type { UserRealtimeRoom } from "./user-account-do"

export type AccountRooms = DurableObjectNamespace<UserRealtimeRoom>

interface ErasableRooms {
  readonly getByName: (userId: string) => {
    readonly eraseAll: () => Promise<void>
  }
}

interface SessionRow {
  readonly id: string
  readonly created_at: number
  readonly last_seen_at: number
  readonly expires_at: number
  readonly device_name: string | null
}

const MAX_LISTED_SESSIONS = 50

export const listSessions = async (
  database: D1Database,
  current: SessionToken
): Promise<UserSessionList> => {
  const { results } = await database
    .prepare(
      `SELECT id, created_at, last_seen_at, expires_at, device_name FROM sessions
       WHERE user_id = ?1 AND revoked_at IS NULL AND expires_at > ?2 ORDER BY last_seen_at DESC LIMIT ?3`
    )
    .bind(current.userId, Date.now(), MAX_LISTED_SESSIONS)
    .all<SessionRow>()
  return results.map((row) => ({
    id: row.id,
    deviceName: row.device_name ?? "Unknown device",
    lastActiveAt: row.last_seen_at,
    createdAt: row.created_at,
    isCurrent: row.id === current.sessionId,
  }))
}

export const revokeSession = async (
  env: Env,
  rooms: AccountRooms,
  target: Pick<SessionToken, "userId" | "sessionId">
): Promise<boolean> => {
  const row = await env.DB.prepare(
    "SELECT id, expires_at FROM sessions WHERE id = ?1 AND user_id = ?2 AND revoked_at IS NULL"
  )
    .bind(target.sessionId, target.userId)
    .first<SessionRow>()
  if (!row) {
    return false
  }
  await rooms
    .getByName(target.userId)
    .revokeSession(target.userId, target.sessionId, row.expires_at)
  await env.DB.prepare("UPDATE sessions SET revoked_at = ?2 WHERE id = ?1")
    .bind(target.sessionId, Date.now())
    .run()
  return true
}

export const revokeOtherSessions = async (
  env: Env,
  rooms: AccountRooms,
  current: SessionToken
): Promise<void> => {
  const { results } = await env.DB.prepare(
    "SELECT id FROM sessions WHERE user_id = ?1 AND id <> ?2 AND revoked_at IS NULL AND expires_at > ?3"
  )
    .bind(current.userId, current.sessionId, Date.now())
    .all<{ id: string }>()
  await Promise.all(
    results.map(({ id }) =>
      revokeSession(env, rooms, { userId: current.userId, sessionId: id })
    )
  )
}

export const finishErasure = async (
  database: D1Database,
  rooms: ErasableRooms,
  userId: string
): Promise<void> => {
  await rooms.getByName(userId).eraseAll()
  await database
    .prepare("DELETE FROM pending_erasures WHERE user_id = ?1")
    .bind(userId)
    .run()
}

export const deleteAccount = async (
  env: Env,
  rooms: ErasableRooms,
  {
    userId,
    confirmEmail,
  }: { readonly userId: string; readonly confirmEmail: string }
): Promise<void> => {
  const user = await env.DB.prepare("SELECT email FROM users WHERE id = ?1")
    .bind(userId)
    .first<{ email: string }>()
  if (!user || user.email.toLowerCase() !== confirmEmail.trim().toLowerCase()) {
    throw failure("ValidationError", "Email does not match")
  }
  await env.DB.batch([
    env.DB.prepare(
      "INSERT OR IGNORE INTO pending_erasures (user_id, requested_at) VALUES (?1, ?2)"
    ).bind(userId, Date.now()),
    env.DB.prepare(
      "DELETE FROM usage_counters WHERE owner_key = 'user:' || ?1"
    ).bind(userId),
    env.DB.prepare("DELETE FROM users WHERE id = ?1").bind(userId),
  ])
  await finishErasure(env.DB, rooms, userId).catch(() => undefined)
}
