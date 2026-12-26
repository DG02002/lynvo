import type { RemotePlaybackIntent } from "~shared/realtime-messages"

import { getMediaNodeTarget } from "~/features/links/media-node-interaction"
import type { ExtractedLink } from "~/features/links/types"
import {
  openInSpecificPlayer,
  selectPlayerForRangeCapability,
} from "~/lib/player-utils"

declare global {
  interface PlaybackHandoffResult {
    readonly accepted: boolean
  }
}

export const toPlaybackIntent = (
  target: string | ExtractedLink
): RemotePlaybackIntent =>
  typeof target === "string"
    ? { url: target, rangeRequest: "unknown" }
    : {
        url: getMediaNodeTarget(target),
        rangeRequest: target.rangeRequest ?? "unknown",
        title: target.label || undefined,
      }

export const openPlaybackHere = (
  intent: RemotePlaybackIntent
): PlaybackHandoffResult =>
  openInSpecificPlayer(
    intent,
    selectPlayerForRangeCapability(intent.rangeRequest)
  )
