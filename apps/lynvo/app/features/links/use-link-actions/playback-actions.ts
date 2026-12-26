import type { RemotePlaybackIntent } from "~shared/realtime-messages"

import {
  openPlaybackHere,
  toPlaybackIntent,
} from "~/features/links/playable-link-handoff"
import type { ExtractedLink } from "~/features/links/types"
import { remotePlay } from "~/lib/remote-play"

import { createPlaybackLock } from "./playback-lock"
import type { PlaybackLock } from "./playback-lock"

export interface PlaybackTargets {
  readonly lock: PlaybackLock
  readonly isRemote: () => boolean
  readonly playRemotely: (intent: RemotePlaybackIntent) => Promise<void>
  readonly playHere: (intent: RemotePlaybackIntent) => PlaybackHandoffResult
}

export const createPlayLink =
  ({ lock, isRemote, playRemotely, playHere }: PlaybackTargets) =>
  async (target: string | ExtractedLink): Promise<PlaybackHandoffResult> => {
    if (!lock.tryLock()) {
      return { accepted: false }
    }
    try {
      const intent = toPlaybackIntent(target)
      if (isRemote()) {
        await playRemotely(intent)
        lock.release()
        return { accepted: true }
      }
      const result = playHere(intent)
      if (result.accepted) {
        lock.holdBriefly()
      } else {
        lock.release()
      }
      return result
    } catch (error) {
      lock.release()
      throw error
    }
  }

const lock = createPlaybackLock({ now: () => performance.now() })

export const releasePlaybackLock = lock.release

export const playLink = createPlayLink({
  lock,
  isRemote: () => remotePlay.getState().target !== null,
  playRemotely: remotePlay.play,
  playHere: openPlaybackHere,
})
