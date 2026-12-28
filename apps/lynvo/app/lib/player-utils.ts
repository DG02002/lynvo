import {
  nonempty,
  numeric,
  struct,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { DAY_MS, STAY_ON_PAGE_PATH } from "~shared/constants"
import {
  playerIdSchema,
  playerPreferencesSchema,
} from "~shared/player-preferences"
import type { PlayerId, PlayerPreferences } from "~shared/player-preferences"

import {
  readStorageJson,
  removeStorageItem,
  writeStorageItem,
} from "~/lib/browser-storage"
import { createExternalStore } from "~/lib/external-store"
import { showPlayerLaunchError } from "~/lib/player-launch-events"

export type { PlayerId } from "~shared/player-preferences"
import type { VideoQuality } from "~shared/video-quality"
export type RangeRequestCapability = "supported" | "unsupported" | "unknown"

export interface PlayerDefinition {
  readonly id: PlayerId
  readonly name: string
  readonly packageNames: ReadonlyArray<string>
  readonly iconUrl: string
}

export const PLAYER_DEFINITIONS: ReadonlyArray<PlayerDefinition> = [
  {
    id: "just",
    name: "Just (Video) Player",
    packageNames: ["com.brouken.player"],
    iconUrl: "/icons/players/just.webp",
  },
  {
    id: "vlc",
    name: "VLC",
    packageNames: ["org.videolan.vlc"],
    iconUrl: "/icons/players/vlc.webp",
  },
  {
    id: "mpv",
    name: "mpv",
    packageNames: ["is.xyz.mpv"],
    iconUrl: "/icons/players/mpv.webp",
  },
  {
    id: "mx",
    name: "MX Player / PRO",
    packageNames: ["com.mxtech.videoplayer.pro", "com.mxtech.videoplayer.ad"],
    iconUrl: "/icons/players/mx.webp",
  },
]

export interface ResolvedPlayerPreferences {
  readonly rangeSupportedPlayerId: PlayerId
  readonly rangeUnsupportedPlayerId: PlayerId
  readonly autoPickServer: boolean
  readonly videoQualities: Array<VideoQuality>
}

const PLAYER_PREFERENCES_STORAGE_KEY = "lynvo:player-preferences:v1"
const INSTALLED_PACKAGE_STORAGE_KEY = "lynvo:installed-player-package:v1"
const INSTALLED_PACKAGE_TTL_MS = 30 * DAY_MS
const LAUNCH_CHECK_DELAY_MS = 2000
const DEFAULT_PLAYER_PREFERENCES: ResolvedPlayerPreferences = {
  rangeSupportedPlayerId: "just",
  rangeUnsupportedPlayerId: "vlc",
  autoPickServer: false,
  videoQualities: [],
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
    autoPickServer: preferences.autoPickServer ?? current.autoPickServer,
    videoQualities: preferences.videoQualities ?? current.videoQualities,
  }
  if (
    next.rangeSupportedPlayerId === current.rangeSupportedPlayerId &&
    next.rangeUnsupportedPlayerId === current.rangeUnsupportedPlayerId &&
    next.autoPickServer === current.autoPickServer &&
    next.videoQualities.join() === current.videoQualities.join()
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

const getStayOnPageUrl = (): string =>
  new URL(STAY_ON_PAGE_PATH, window.location.origin).href

interface LaunchTarget {
  readonly packageName: string
  readonly isOneOfMany: boolean
}

const buildIntentUrl = (
  { url, title }: PlayableMedia,
  target?: LaunchTarget
): string => {
  const extras = [
    "action=android.intent.action.VIEW",
    "type=video/*",
    ...(target ? [`package=${target.packageName}`] : []),
    ...(target?.isOneOfMany
      ? [`S.browser_fallback_url=${encodeURIComponent(getStayOnPageUrl())}`]
      : []),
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

type ScheduleLaunchCheck = (check: () => void, delayMs: number) => () => void
const scheduleLaunchCheck: ScheduleLaunchCheck = (check, delayMs) => {
  const timer = window.setTimeout(check, delayMs)
  return () => window.clearTimeout(timer)
}
const watchLaunch = ({
  schedule,
  onLeft,
  onStayed,
}: {
  readonly schedule: ScheduleLaunchCheck
  readonly onLeft?: () => void
  readonly onStayed: () => void
}): void => {
  const controller = new AbortController()
  const cancel = () => {
    cancelCheck()
    controller.abort()
    onLeft?.()
  }
  const cancelCheck = schedule(() => {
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

const installedPackageSchema = struct({
  packageName: nonempty,
  expiresAt: numeric,
})

const orderPackages = ({
  packageNames,
}: PlayerDefinition): ReadonlyArray<string> => {
  const installed = readStorageJson(
    INSTALLED_PACKAGE_STORAGE_KEY,
    installedPackageSchema
  )
  return installed &&
    installed.expiresAt > Date.now() &&
    packageNames.includes(installed.packageName)
    ? [
        installed.packageName,
        ...packageNames.filter((name) => name !== installed.packageName),
      ]
    : packageNames
}

const rememberInstalledPackage = (packageName: string): void => {
  writeStorageItem(
    INSTALLED_PACKAGE_STORAGE_KEY,
    JSON.stringify({
      packageName,
      expiresAt: Date.now() + INSTALLED_PACKAGE_TTL_MS,
    })
  )
}

const launchFirstInstalled = (
  media: PlayableMedia,
  packageNames: ReadonlyArray<string>,
  {
    onNoneInstalled,
    schedule,
  }: { onNoneInstalled: () => void; schedule: ScheduleLaunchCheck }
): boolean => {
  const isOneOfMany = packageNames.length > 1
  const launch = (index: number): boolean => {
    const packageName = packageNames[index]
    if (!launchIntent(buildIntentUrl(media, { packageName, isOneOfMany }))) {
      return false
    }
    watchLaunch({
      schedule,
      onLeft: isOneOfMany
        ? () => rememberInstalledPackage(packageName)
        : undefined,
      onStayed: () => {
        if (index + 1 < packageNames.length) {
          launch(index + 1)
          return
        }
        if (isOneOfMany) {
          removeStorageItem(INSTALLED_PACKAGE_STORAGE_KEY)
        }
        onNoneInstalled()
      },
    })
    return true
  }
  return launch(0)
}

export const openInSpecificPlayer = (
  media: PlayableMedia,
  player: PlayerDefinition,
  schedule: ScheduleLaunchCheck = scheduleLaunchCheck
): { readonly accepted: boolean } => {
  const reportFailure = (isAndroid: boolean) =>
    showPlayerLaunchError({
      playerName: player.name,
      playerIconUrl: player.iconUrl,
      media: isAndroid ? media : undefined,
    })
  const accepted = launchFirstInstalled(media, orderPackages(player), {
    schedule,
    onNoneInstalled: () => reportFailure(true),
  })
  if (!accepted) {
    reportFailure(false)
  }
  return { accepted }
}
