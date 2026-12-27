import { readSourceError } from "@dg02002/lynvo-plugin-server-protocol"

import { createOutboundHttpTransport } from "./outbound-http"

const CHECK_TIMEOUT_MS = 3500
const ERROR_PAGE_LIMIT_BYTES = 256 * 1024
const CERTAIN_PROBLEMS: ReadonlySet<string> = new Set([
  "SOURCE_NOT_FOUND",
  "SOURCE_QUOTA_EXCEEDED",
])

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
