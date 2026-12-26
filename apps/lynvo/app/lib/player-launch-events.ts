import type { PlayableMedia } from "~/lib/player-utils"

const PLAYER_LAUNCH_ERROR_EVENT = "lynvo:player-launch-error"

export interface PlayerLaunchErrorDetail {
  readonly playerName: string
  readonly playerIconUrl: string
  readonly media?: PlayableMedia
}

declare global {
  interface WindowEventMap {
    [PLAYER_LAUNCH_ERROR_EVENT]: CustomEvent<PlayerLaunchErrorDetail>
  }
}

export const showPlayerLaunchError = (
  detail: PlayerLaunchErrorDetail
): void => {
  window.dispatchEvent(new CustomEvent(PLAYER_LAUNCH_ERROR_EVENT, { detail }))
}

export const subscribeToPlayerLaunchErrors = (
  listener: (detail: PlayerLaunchErrorDetail) => void
): (() => void) => {
  const handle = (event: CustomEvent<PlayerLaunchErrorDetail>) =>
    listener(event.detail)
  window.addEventListener(PLAYER_LAUNCH_ERROR_EVENT, handle)
  return () => window.removeEventListener(PLAYER_LAUNCH_ERROR_EVENT, handle)
}
