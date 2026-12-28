import type { ServerMessage, SyncOp } from "~shared/realtime-messages"

import { openPlaybackHere } from "~/features/links/playable-link-handoff"
import { libraryStore, startLibrary } from "~/features/links/use-links"
import { endSession, followSignOutInOtherTabs } from "~/lib/account-session"
import {
  receivePlayerPreferences,
  refreshPlayerPreferences,
} from "~/lib/player-preferences-sync"
import {
  serverPlayerPreferencesStore,
  startRealtime,
  subscribeToServerMessages,
} from "~/lib/realtime/client"
import { remotePlay, setRemotePlaybackOpener } from "~/lib/remote-play"
import { invalidateResources } from "~/lib/resource"
import { getSessionUser, refreshSession } from "~/lib/session-store"
import { whenIdle } from "~/lib/when-idle"

import { startAppUpdates } from "./app-update"

let isStarted = false

const checkSession = async (): Promise<void> => {
  try {
    const session = await refreshSession()
    if (session.status === "guest") {
      void endSession()
    }
  } catch {
    return
  }
}

const PLUGIN_RESOURCES = ["plugin-servers", "plugin-domains", "usage"]
const LIBRARY_RESOURCES = ["storage", "usage"]

const getChangedResources = (op: SyncOp): ReadonlyArray<string> => {
  if (op.kind === "resync") {
    return [...PLUGIN_RESOURCES, "proxy", "storage"]
  }
  if (op.kind !== "settings") {
    return LIBRARY_RESOURCES
  }
  return op.scope === "plugins" ? PLUGIN_RESOURCES : [op.scope]
}

const followSettingsChanges = (message: ServerMessage): void => {
  if (message.type !== "sync.delta") {
    return
  }
  invalidateResources(getChangedResources(message.op))
  if (message.op.kind === "settings" && message.op.scope === "player") {
    void refreshPlayerPreferences().catch(() => undefined)
  }
}

export const startAppRuntime = async (): Promise<void> => {
  if (isStarted || !getSessionUser()) {
    return
  }
  isStarted = true
  const libraryReady = startLibrary()
  remotePlay.restore()
  setRemotePlaybackOpener((intent) => Promise.resolve(openPlaybackHere(intent)))
  subscribeToServerMessages(remotePlay.receive)
  subscribeToServerMessages(followSettingsChanges)
  serverPlayerPreferencesStore.subscribe(() =>
    receivePlayerPreferences(serverPlayerPreferencesStore.getSnapshot())
  )
  await libraryReady
  startRealtime({
    getSinceVersion: () => {
      const { isLoaded, version } = libraryStore.getState()
      return isLoaded ? version : undefined
    },
    onRefused: () => void checkSession(),
    onSessionEnded: () => void endSession(),
  })
  followSignOutInOtherTabs()
  whenIdle(() => void startAppUpdates())
}
