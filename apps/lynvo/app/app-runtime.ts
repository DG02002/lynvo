import type { ServerMessage } from "~shared/realtime-messages"

import { openPlaybackHere } from "~/features/links/playable-link-handoff"
import { libraryStore, startLibrary } from "~/features/links/use-links"
import { clearSettingsDataCacheForUser } from "~/features/site/settings/settings-data-cache"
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
import { getSessionUser, refreshSession } from "~/lib/session-store"
import { whenIdle } from "~/lib/when-idle"

import { startAppUpdates } from "./app-update"

let isStarted = false

const checkSession = async (): Promise<void> => {
  try {
    const session = await refreshSession()
    if (session.status === "guest") {
      endSession()
    }
  } catch {
    return
  }
}

const followSettingsChanges = (message: ServerMessage): void => {
  if (message.type !== "sync.delta") {
    return
  }
  const userId = getSessionUser()?.userId
  if (userId) {
    clearSettingsDataCacheForUser(userId)
  }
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
    onSessionEnded: () => endSession(),
  })
  followSignOutInOtherTabs()
  whenIdle(() => void startAppUpdates())
}
