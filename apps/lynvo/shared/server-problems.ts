import { SOURCE_TIMEOUT_CODE } from "./extraction-error-codes"

const SERVER_PROBLEM_REASONS = {
  SOURCE_NOT_FOUND: "no longer has this file.",
  SOURCE_QUOTA_EXCEEDED: "has used up its download limit for this file.",
  SOURCE_DENIED: "refused to send this file.",
  [SOURCE_TIMEOUT_CODE]: "took too long to answer.",
  LINK_EXPIRED: "gave a link that has expired.",
  LINK_REJECTED: "doesn’t accept its own link to this file.",
  LINK_INVALID: "gave a link that can’t be opened.",
  SIGN_IN_REQUIRED: "needs a sign-in to send this file.",
  PAYMENT_REQUIRED: "wants payment for this file.",
  BROWSER_CHECK: "only sends this file after a browser check.",
  LEGAL_BLOCK: "can’t share this file for legal reasons.",
  BANDWIDTH_EXCEEDED: "has reached its bandwidth limit.",
  TOO_MANY_REQUESTS: "is getting too many requests.",
  TOO_MANY_REDIRECTS: "redirects too many times.",
  BAD_CERTIFICATE: "has a broken security certificate.",
  UNREACHABLE: "can’t be reached right now.",
  DOWN: "isn’t working right now.",
  WEB_PAGE: "sent a web page instead of the video.",
  ARCHIVE: "sent an archive instead of the video.",
  NOT_VIDEO: "didn’t send a video.",
  EMPTY_FILE: "sent an empty file.",
  UNKNOWN: "couldn’t send this file.",
} as const

export type ServerProblemCode = keyof typeof SERVER_PROBLEM_REASONS

const reasonsByCode: ReadonlyMap<string, string> = new Map(
  Object.entries(SERVER_PROBLEM_REASONS)
)

export const describeServerProblem = (code: string): string =>
  reasonsByCode.get(code) ?? SERVER_PROBLEM_REASONS.UNKNOWN
