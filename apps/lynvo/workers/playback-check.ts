import { readSourceError } from "@dg02002/lynvo-plugin-server-protocol"
import type { RangeRequestCapability } from "@dg02002/lynvo-plugin-server-protocol"

import { createOutboundHttpTransport } from "./outbound-http"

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

const checkServer = async ({
  url,
  rangeRequest,
}: ServerToCheck): Promise<PickedServer | undefined> => {
  try {
    const { status, headers } = await createOutboundHttpTransport({
      allowLocalDevelopment: import.meta.env.DEV,
    }).fetch(url, {
      headers: { "Accept-Encoding": "identity", Range: "bytes=0-0" },
      timeoutMs: CHECK_TIMEOUT_MS,
      responseBodyMode: "discard",
    })
    const isMedia = !PAGE_CONTENT_TYPE.test(headers.get("Content-Type") ?? "")
    if (!isMedia || (status !== 200 && status !== 206)) {
      return undefined
    }
    const measured = status === 206 ? "supported" : "unsupported"
    return {
      url,
      rangeRequest: rangeRequest === "supported" ? rangeRequest : measured,
    }
  } catch {
    return undefined
  }
}

const findFirstWorking = async ([first, ...rest]: ReadonlyArray<
  Promise<PickedServer | undefined>
>): Promise<PickedServer | undefined> =>
  (await first) ?? (rest.length > 0 ? findFirstWorking(rest) : undefined)

export const pickServer = (
  servers: ReadonlyArray<ServerToCheck>
): Promise<PickedServer | undefined> =>
  findFirstWorking(servers.map(checkServer))

export const findPlaybackProblem = async (
  url: string
): Promise<string | undefined> => {
  try {
    const response = await createOutboundHttpTransport({
      allowLocalDevelopment: import.meta.env.DEV,
    }).fetch(url, {
      headers: { "Accept-Encoding": "identity", Range: "bytes=0-0" },
      timeoutMs: CHECK_TIMEOUT_MS,
      maximumResponseBytes: ERROR_PAGE_LIMIT_BYTES,
    })
    const code = (await readSourceError(response))?.code
    return code && CERTAIN_PROBLEMS.has(code) ? code : undefined
  } catch {
    return undefined
  }
}
