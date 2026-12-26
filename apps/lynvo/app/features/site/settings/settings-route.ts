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

export interface SettingsRoute {
  activeTab: SettingsTab
  showActiveSessions: boolean
}

const isSettingsTab = (value: string): value is SettingsTab =>
  SETTINGS_TAB_VALUES.some((tab) => tab === value)

export const getSettingsPath = (
  tab: SettingsTab,
  subview?: "active-sessions"
) =>
  subview === "active-sessions"
    ? "/settings/security/active-sessions"
    : `/settings/${tab}`

export const parseSettingsRoute = (
  section?: string,
  subview?: string
): SettingsRoute | null => {
  if (!section) {
    return { activeTab: "general", showActiveSessions: false }
  }
  if (!isSettingsTab(section)) {
    return null
  }
  if (!subview) {
    return { activeTab: section, showActiveSessions: false }
  }
  if (section === "security" && subview === "active-sessions") {
    return { activeTab: "security", showActiveSessions: true }
  }
  return null
}
