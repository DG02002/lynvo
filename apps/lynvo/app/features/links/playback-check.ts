import {
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { describeSourceFailure } from "~shared/extraction-error-codes"

import { requestJson } from "~/lib/api/client"

import { forgetServer } from "./server-pick"

const CHECK_TIMEOUT_MS = 4000

const playbackCheckSchema = struct({ problem: optional(text) })

const findPlaybackProblem = async (
  url: string
): Promise<string | undefined> => {
  try {
    const { problem } = await requestJson(
      "/api/playback/check",
      { method: "POST", payload: { url }, timeoutMs: CHECK_TIMEOUT_MS },
      playbackCheckSchema
    )
    return problem && describeSourceFailure(problem)
  } catch {
    return undefined
  }
}

export const confirmPlayback = async (
  url: string,
  onPlayed: () => void,
  onProblem: (message: string) => void
): Promise<void> => {
  const problem = await findPlaybackProblem(url)
  if (problem === undefined) {
    onPlayed()
    return
  }
  forgetServer(url)
  onProblem(problem)
}
