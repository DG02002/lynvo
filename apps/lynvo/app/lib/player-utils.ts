import {
  playerIdSchema,
  playerPreferencesSchema,
} from "~shared/player-preferences"
import type { PlayerId, PlayerPreferences } from "~shared/player-preferences"

import { readStorageJson, writeStorageItem } from "~/lib/browser-storage"
import { createExternalStore } from "~/lib/external-store"
import { showPlayerLaunchError } from "~/lib/player-launch-events"

export type { PlayerId } from "~shared/player-preferences"
export type RangeRequestCapability = "supported" | "unsupported" | "unknown"

export interface PlayerDefinition {
  readonly id: PlayerId
  readonly name: string
  readonly packageName: string
  readonly iconUrl: string
}

export const PLAYER_DEFINITIONS: ReadonlyArray<PlayerDefinition> = [
  {
    id: "just",
    name: "Just (Video) Player",
    packageName: "com.brouken.player",
    iconUrl: "/icons/players/just.webp",
  },
  {
    id: "vlc",
    name: "VLC",
    packageName: "org.videolan.vlc",
    iconUrl: "/icons/players/vlc.webp",
  },
  {
    id: "mpv",
    name: "mpv",
    packageName: "is.xyz.mpv",
    iconUrl: "/icons/players/mpv.webp",
  },
  {
    id: "mx",
    name: "MX Player",
    packageName: "com.mxtech.videoplayer.ad",
    iconUrl: "/icons/players/mx.webp",
  },
  {
    id: "mx-pro",
    name: "MX Player Pro",
    packageName: "com.mxtech.videoplayer.pro",
    iconUrl: "/icons/players/mx.webp",
  },
]

export type ResolvedPlayerPreferences = Required<{
  readonly [Key in keyof PlayerPreferences]: PlayerId
}>

const PLAYER_PREFERENCES_STORAGE_KEY = "lynvo:player-preferences:v1"
const LAUNCH_CHECK_DELAY_MS = 2000
const DEFAULT_PLAYER_PREFERENCES: ResolvedPlayerPreferences = {
  rangeSupportedPlayerId: "just",
  rangeUnsupportedPlayerId: "vlc",
}

const playerPreferencesStore = createExternalStore<ResolvedPlayerPreferences>({
  ...DEFAULT_PLAYER_PREFERENCES,
  ...readStorageJson(PLAYER_PREFERENCES_STORAGE_KEY, playerPreferencesSchema),
})

export const getPlayerPreferences = playerPreferencesStore.getSnapshot
export const subscribeToPlayerPreferences = playerPreferencesStore.subscribe
export const getDefaultPlayerPreferences = (): ResolvedPlayerPreferences =>
  DEFAULT_PLAYER_PREFERENCES

export const setPlayerPreferences = (preferences: PlayerPreferences): void => {
  const current = playerPreferencesStore.getSnapshot()
  const next: ResolvedPlayerPreferences = {
    rangeSupportedPlayerId:
      preferences.rangeSupportedPlayerId ?? current.rangeSupportedPlayerId,
    rangeUnsupportedPlayerId:
      preferences.rangeUnsupportedPlayerId ?? current.rangeUnsupportedPlayerId,
  }
  if (
    next.rangeSupportedPlayerId === current.rangeSupportedPlayerId &&
    next.rangeUnsupportedPlayerId === current.rangeUnsupportedPlayerId
  ) {
    return
  }
  playerPreferencesStore.set(next)
  writeStorageItem(PLAYER_PREFERENCES_STORAGE_KEY, JSON.stringify(next))
}

export const parsePlayerId = (value: string | null): PlayerId | undefined => {
  const parsed = playerIdSchema.decode(value)
  return parsed.ok ? parsed.success : undefined
}

export const selectPlayerForRangeCapability = (
  rangeRequest: RangeRequestCapability = "unknown"
): PlayerDefinition => {
  const { rangeSupportedPlayerId, rangeUnsupportedPlayerId } =
    playerPreferencesStore.getSnapshot()
  const playerId =
    rangeRequest === "unsupported"
      ? rangeUnsupportedPlayerId
      : rangeSupportedPlayerId
  return (
    PLAYER_DEFINITIONS.find((player) => player.id === playerId) ??
    PLAYER_DEFINITIONS[0]
  )
}

export interface PlayableMedia {
  readonly url: string
  readonly title?: string
}

export const buildIntentUrl = (
  { url, title }: PlayableMedia,
  player?: Pick<PlayerDefinition, "packageName">
): string => {
  const extras = [
    "action=android.intent.action.VIEW",
    "type=video/*",
    ...(player ? [`package=${player.packageName}`] : []),
    ...(title ? [`S.title=${encodeURIComponent(title)}`] : []),
    "end",
  ].join(";")
  const media = URL.canParse(url) ? new URL(url) : undefined
  if (!media?.host) {
    return `intent:${url}#Intent;${extras}`
  }
  const scheme = media.protocol.slice(0, -1)
  return `intent${media.href.slice(scheme.length)}#Intent;scheme=${scheme};${extras}`
}

const launchIntent = (intentUrl: string): boolean => {
  if (!/android/i.test(navigator.userAgent)) {
    return false
  }
  const anchor = document.createElement("a")
  anchor.href = intentUrl
  anchor.style.display = "none"
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  return true
}

const reportIfPageStaysOpen = (onStayed: () => void): void => {
  const controller = new AbortController()
  const cancel = () => {
    window.clearTimeout(timer)
    controller.abort()
  }
  const timer = window.setTimeout(() => {
    controller.abort()
    if (document.visibilityState === "visible" && document.hasFocus()) {
      onStayed()
    }
  }, LAUNCH_CHECK_DELAY_MS)
  const { signal } = controller
  window.addEventListener("blur", cancel, { signal })
  window.addEventListener("pagehide", cancel, { signal })
  document.addEventListener("visibilitychange", cancel, { signal })
}

export const openInAnyPlayer = (media: PlayableMedia): boolean =>
  launchIntent(buildIntentUrl(media))

export const openInSpecificPlayer = (
  media: PlayableMedia,
  player: PlayerDefinition
): { readonly accepted: boolean } => {
  const reportFailure = (isAndroid: boolean) =>
    showPlayerLaunchError({
      playerName: player.name,
      playerIconUrl: player.iconUrl,
      media: isAndroid ? media : undefined,
    })
  if (!launchIntent(buildIntentUrl(media, player))) {
    reportFailure(false)
    return { accepted: false }
  }
  reportIfPageStaysOpen(() => reportFailure(true))
  return { accepted: true }
}
