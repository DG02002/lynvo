import {
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { describeSourceFailure } from "~shared/extraction-error-codes"
import { describeServerProblem } from "~shared/server-problems"

import { requestJson } from "~/lib/api/client"

import { forgetServer } from "./server-pick"

const CHECK_TIMEOUT_MS = 65_000

const playbackCheckSchema = struct({ problem: optional(text) })

interface PlaybackProblem {
  readonly message: string
  readonly serverReason: string
}

const findPlaybackProblem = async (
  url: string
): Promise<PlaybackProblem | undefined> => {
  try {
    const { problem } = await requestJson(
      "/api/playback/check",
      { method: "POST", payload: { url }, timeoutMs: CHECK_TIMEOUT_MS },
      playbackCheckSchema
    )
    const message = problem && describeSourceFailure(problem)
    return message
      ? { message, serverReason: describeServerProblem(problem) }
      : undefined
  } catch {
    return undefined
  }
}

export const confirmPlayback = async (
  url: string,
  onPlayed: () => void,
  onProblem: (problem: PlaybackProblem) => void
): Promise<void> => {
  const problem = await findPlaybackProblem(url)
  if (problem === undefined) {
    onPlayed()
    return
  }
  forgetServer(url)
  onProblem(problem)
}
