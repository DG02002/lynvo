import type { RangeRequestCapability } from "@dg02002/lynvo-plugin-server-protocol"
import type { ServerProblemCode } from "~shared/server-problems"

import { createOutboundHttpTransport } from "./outbound-http"
import { findAnswerProblem, findRequestProblem } from "./server-answer"

const CHECK_TIMEOUT_MS = 60_000
const PREFERRED_SERVER_WAIT_MS = 5000
const CERTAIN_PROBLEMS: ReadonlySet<ServerProblemCode> = new Set([
  "SOURCE_NOT_FOUND",
  "SOURCE_QUOTA_EXCEEDED",
  "LINK_EXPIRED",
  "LINK_REJECTED",
])

interface ServerProblem {
  readonly url: string
  readonly code: ServerProblemCode
}

interface ServerToCheck {
  readonly url: string
  readonly rangeRequest?: RangeRequestCapability
}

interface PickedServer {
  readonly url: string
  readonly rangeRequest: RangeRequestCapability
}

interface ServerPick {
  readonly picked?: PickedServer
  readonly problems?: ReadonlyArray<ServerProblem>
}

type CheckedServer =
  | { readonly kind: "working"; readonly server: PickedServer }
  | { readonly kind: "down"; readonly problem: ServerProblem }

const askForFirstByte = (url: string): Promise<Response> =>
  createOutboundHttpTransport({
    allowLocalDevelopment: import.meta.env.DEV,
  }).fetch(url, {
    headers: { "Accept-Encoding": "identity", Range: "bytes=0-0" },
    maximumResponseBytes: Number.POSITIVE_INFINITY,
    responseBodyMode: "stream",
    timeoutMs: CHECK_TIMEOUT_MS,
  })

const checkServer = async ({
  url,
  rangeRequest,
}: ServerToCheck): Promise<CheckedServer> => {
  try {
    const response = await askForFirstByte(url)
    const code = await findAnswerProblem(response)
    if (code) {
      return { kind: "down", problem: { url, code } }
    }
    const measured = response.status === 206 ? "supported" : "unsupported"
    return {
      kind: "working",
      server: {
        url,
        rangeRequest: rangeRequest === "supported" ? rangeRequest : measured,
      },
    }
  } catch (error) {
    return { kind: "down", problem: { url, code: findRequestProblem(error) } }
  }
}

const findFirstWorking = async (
  checks: ReadonlyArray<Promise<CheckedServer>>,
  problems: ReadonlyArray<ServerProblem> = []
): Promise<ServerPick> => {
  if (problems.length === checks.length) {
    return { problems }
  }
  const checked = await checks[problems.length]
  return checked.kind === "working"
    ? { picked: checked.server }
    : findFirstWorking(checks, [...problems, checked.problem])
}

const findAnyWorking = async (
  checks: ReadonlyArray<Promise<CheckedServer>>
): Promise<ServerPick> => {
  await new Promise((resolve) => {
    setTimeout(resolve, PREFERRED_SERVER_WAIT_MS)
  })
  return Promise.any(
    checks.map(async (check) => {
      const checked = await check
      if (checked.kind === "down") {
        throw new Error("The server is down.")
      }
      return { picked: checked.server }
    })
  )
}

export const pickServer = (
  servers: ReadonlyArray<ServerToCheck>
): Promise<ServerPick> => {
  const checks = servers.map(checkServer)
  const inOrder = findFirstWorking(checks)
  return Promise.race([inOrder, findAnyWorking(checks).catch(() => inOrder)])
}

export const findPlaybackProblem = async (
  url: string
): Promise<ServerProblemCode | undefined> => {
  const checked = await checkServer({ url })
  return checked.kind === "down" && CERTAIN_PROBLEMS.has(checked.problem.code)
    ? checked.problem.code
    : undefined
}
