import { OPENING_RESET_DELAY_MS } from "./constants"

export interface PlaybackLockClock {
  readonly now: () => number
}

export const createPlaybackLock = ({ now }: PlaybackLockClock) => {
  let lockedUntil = 0
  return {
    tryLock: (): boolean => {
      if (now() < lockedUntil) {
        return false
      }
      lockedUntil = Number.POSITIVE_INFINITY
      return true
    },
    holdBriefly: (): void => {
      lockedUntil = now() + OPENING_RESET_DELAY_MS
    },
    release: (): void => {
      lockedUntil = 0
    },
  }
}

export type PlaybackLock = ReturnType<typeof createPlaybackLock>
