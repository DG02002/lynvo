import { readSourceError } from "@dg02002/lynvo-plugin-server-protocol"
import type { RangeRequestCapability } from "@dg02002/lynvo-plugin-server-protocol"
import type { ServerProblem } from "~shared/server-pick"

import { createOutboundHttpTransport } from "./outbound-http"
import type { OutboundHttpRequestOptions } from "./outbound-http"

const CHECK_TIMEOUT_MS = 3500
const ERROR_PAGE_LIMIT_BYTES = 256 * 1024
const CERTAIN_PROBLEMS: ReadonlySet<string> = new Set([
  "SOURCE_NOT_FOUND",
  "SOURCE_QUOTA_EXCEEDED",
])

const PAGE_CONTENT_TYPE = /^(?:text\/html|application\/(?:json|xhtml|xml))/i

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

const askForFirstByte = (
  url: string,
  options: Pick<
    OutboundHttpRequestOptions,
    "maximumResponseBytes" | "responseBodyMode"
  >
): Promise<Response> =>
  createOutboundHttpTransport({
    allowLocalDevelopment: import.meta.env.DEV,
  }).fetch(url, {
    ...options,
    headers: { "Accept-Encoding": "identity", Range: "bytes=0-0" },
    timeoutMs: CHECK_TIMEOUT_MS,
  })

const checkServer = async ({
  url,
  rangeRequest,
}: ServerToCheck): Promise<CheckedServer> => {
  const down = (code = "SOURCE_UNAVAILABLE"): CheckedServer => ({
    kind: "down",
    problem: { url, code },
  })
  try {
    const response = await askForFirstByte(url, {
      maximumResponseBytes: Number.POSITIVE_INFINITY,
      responseBodyMode: "stream",
    })
    const { status, headers } = response
    const error = await readSourceError(response)
    if (!error) {
      await response.body?.cancel()
    }
    const isMedia = !PAGE_CONTENT_TYPE.test(headers.get("Content-Type") ?? "")
    if (!isMedia || (status !== 200 && status !== 206)) {
      return down(error?.code)
    }
    const measured = status === 206 ? "supported" : "unsupported"
    return {
      kind: "working",
      server: {
        url,
        rangeRequest: rangeRequest === "supported" ? rangeRequest : measured,
      },
    }
  } catch {
    return down()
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

export const pickServer = (
  servers: ReadonlyArray<ServerToCheck>
): Promise<ServerPick> => findFirstWorking(servers.map(checkServer))

export const findPlaybackProblem = async (
  url: string
): Promise<string | undefined> => {
  try {
    const response = await askForFirstByte(url, {
      maximumResponseBytes: ERROR_PAGE_LIMIT_BYTES,
    })
    const code = (await readSourceError(response))?.code
    return code && CERTAIN_PROBLEMS.has(code) ? code : undefined
  } catch {
    return undefined
  }
}
