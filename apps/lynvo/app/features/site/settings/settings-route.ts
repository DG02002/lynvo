import { useSessionUser } from "~/lib/session-store"

const SETTINGS_TAB_VALUES = [
  "general",
  "account",
  "security",
  "plugins",
  "proxy",
  "usage",
  "storage",
  "player",
] as const

export type SettingsTab = (typeof SETTINGS_TAB_VALUES)[number]

export interface SettingsUser {
  readonly id: string
  readonly email: string
  readonly name?: string | null
  readonly sid: string
}

const SIGNED_OUT_USER: SettingsUser = { id: "", email: "", sid: "" }

export const useSettingsUser = (): SettingsUser => {
  const user = useSessionUser()
  return user
    ? {
        id: user.userId,
        email: user.email,
        name: user.displayName,
        sid: user.sessionId,
      }
    : SIGNED_OUT_USER
}

export const getSettingsPath = (
  tab: SettingsTab,
  subview?: "active-sessions"
) =>
  subview === "active-sessions"
    ? "/settings/security/active-sessions"
    : `/settings/${tab}`
