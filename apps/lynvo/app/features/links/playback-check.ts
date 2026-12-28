import {
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { describeSourceFailure } from "~shared/extraction-error-codes"

import { requestJson } from "~/lib/api/client"
import { showErrorToast } from "~/lib/toast-notifications"

import { forgetPickedServer } from "./server-pick"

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

const whenPageIsVisible = (): Promise<void> =>
  new Promise((resolve) => {
    const check = () => {
      if (document.visibilityState === "visible") {
        document.removeEventListener("visibilitychange", check)
        resolve()
      }
    }
    document.addEventListener("visibilitychange", check)
    check()
  })

export const confirmPlayback = async (
  url: string,
  onPlayed: () => void,
  onProblem?: () => void
): Promise<void> => {
  const problem = await findPlaybackProblem(url)
  if (problem === undefined) {
    onPlayed()
    return
  }
  forgetPickedServer(url)
  await whenPageIsVisible()
  showErrorToast({
    title: "This link can’t play right now",
    description: problem,
  })
  onProblem?.()
}
