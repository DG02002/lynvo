import {
  literal,
  nonempty,
  nullable,
  optional,
  struct,
  text,
  union,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { useSyncExternalStore } from "react"

import {
  readStorageJson,
  wipeAccountStorage,
  writeStorageItem,
} from "./browser-storage"
import { takeEarlyResponse } from "./early-responses"
import { createExternalStore } from "./external-store"
import { hasSignedInHint } from "./signed-in-hint"

const SESSION_STORAGE_KEY = "lynvo-session:v1"

const sessionUserSchema = struct({
  userId: nonempty,
  sessionId: nonempty,
  email: text,
  displayName: optional(nullable(text)),
  avatarUrl: optional(nullable(text)),
})

const sessionStatusSchema = union([
  struct({ status: literal("unauthenticated") }),
  struct({
    status: literal("authenticated"),
    userId: nonempty,
    sessionId: nonempty,
    email: text,
    displayName: optional(nullable(text)),
    avatarUrl: optional(nullable(text)),
  }),
])

export type SessionUser = typeof sessionUserSchema.Type

export type Session =
  | { readonly status: "unknown" }
  | { readonly status: "guest" }
  | { readonly status: "member"; readonly user: SessionUser }

const UNKNOWN: Session = { status: "unknown" }
const GUEST: Session = { status: "guest" }

const readCachedSession = (): Session => {
  if (!hasSignedInHint()) {
    return UNKNOWN
  }
  const user = readStorageJson(SESSION_STORAGE_KEY, sessionUserSchema)
  return user ? { status: "member", user } : UNKNOWN
}

const store = createExternalStore<Session>(readCachedSession())

export const getSessionUser = (): SessionUser | undefined => {
  const session = store.getSnapshot()
  return session.status === "member" ? session.user : undefined
}

const isSameUser = (left: SessionUser, right: SessionUser): boolean =>
  left.userId === right.userId &&
  left.sessionId === right.sessionId &&
  left.email === right.email &&
  left.displayName === right.displayName &&
  left.avatarUrl === right.avatarUrl

const becomeMember = async (user: SessionUser): Promise<Session> => {
  const current = getSessionUser()
  if (current && isSameUser(current, user)) {
    return store.getSnapshot()
  }
  if (current && current.userId !== user.userId) {
    await wipeAccountStorage()
  }
  writeStorageItem(SESSION_STORAGE_KEY, JSON.stringify(user))
  store.set({ status: "member", user })
  return store.getSnapshot()
}

export const becomeGuest = async (): Promise<Session> => {
  store.set(GUEST)
  await wipeAccountStorage()
  return GUEST
}

let pendingCheck: Promise<Session> | undefined

const fetchSession = async (): Promise<Session> => {
  const response =
    (await takeEarlyResponse("session")) ??
    (await fetch("/api/auth/session/status", {
      cache: "no-store",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    }))
  if (!response.ok) {
    throw new Error(`Session check failed with status ${response.status}`)
  }
  const status = sessionStatusSchema.parse(await response.json())
  if (status.status === "unauthenticated") {
    return await becomeGuest()
  }
  const { status: _status, ...user } = status
  return await becomeMember(user)
}

export const refreshSession = (): Promise<Session> => {
  pendingCheck ??= fetchSession().finally(() => {
    pendingCheck = undefined
  })
  return pendingCheck
}

export const ensureSession = async (): Promise<Session> => {
  const session = store.getSnapshot()
  return session.status === "unknown" ? await refreshSession() : session
}

const useSession = (): Session =>
  useSyncExternalStore(store.subscribe, store.getSnapshot, () => UNKNOWN)

export const useSessionUser = (): SessionUser | undefined => {
  const session = useSession()
  return session.status === "member" ? session.user : undefined
}
