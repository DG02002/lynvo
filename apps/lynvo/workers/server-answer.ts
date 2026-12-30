import {
  createSourceError,
  readBoundedResponseText,
} from "@dg02002/lynvo-plugin-server-protocol"
import { SOURCE_TIMEOUT_CODE } from "~shared/extraction-error-codes"
import type { ServerProblemCode } from "~shared/server-problems"

import { OutboundHttpError } from "./outbound-http"

const ERROR_PAGE_LIMIT_BYTES = 256 * 1024

const WEB_PAGE_TYPE = /^(?:text\/html|application\/xhtml)/i
const DATA_TYPE = /^(?:application|text)\/(?:json|xml|problem\+)/i
const ARCHIVE_TYPE =
  /^application\/(?:zip|x-zip|gzip|vnd\.rar|x-rar|x-7z|x-tar)/i
const EMPTY_RANGE = /^bytes \*\/0$/i

const PROBLEM_MESSAGES: ReadonlyArray<readonly [RegExp, ServerProblemCode]> = [
  [
    /<code>(?:expiredrequest|expiredtoken|requestexpired)<|\b(?:request|link|url|token|signature) (?:has |is )?expired\b/i,
    "LINK_EXPIRED",
  ],
  [
    /<code>(?:unauthorized|invalidaccesskeyid|signaturedoesnotmatch|invalidtoken|accountproblem)</i,
    "LINK_REJECTED",
  ],
  [/<code>nosuch(?:key|bucket)</i, "SOURCE_NOT_FOUND"],
  [/<code>(?:slowdown|toomanyrequests)</i, "TOO_MANY_REQUESTS"],
  [
    /bandwidth limit exceeded|download_cap_exceeded|error code: 1027/i,
    "BANDWIDTH_EXCEEDED",
  ],
  [/bucket cannot be viewed/i, "SOURCE_DENIED"],
]

const PROBLEM_STATUSES: ReadonlyMap<number, ServerProblemCode> = new Map([
  [401, "SIGN_IN_REQUIRED"],
  [402, "PAYMENT_REQUIRED"],
  [403, "SOURCE_DENIED"],
  [404, "SOURCE_NOT_FOUND"],
  [408, SOURCE_TIMEOUT_CODE],
  [410, "SOURCE_NOT_FOUND"],
  [429, "TOO_MANY_REQUESTS"],
  [451, "LEGAL_BLOCK"],
  [504, SOURCE_TIMEOUT_CODE],
  [509, "BANDWIDTH_EXCEEDED"],
  [521, "UNREACHABLE"],
  [522, "UNREACHABLE"],
  [523, "UNREACHABLE"],
  [524, SOURCE_TIMEOUT_CODE],
  [525, "BAD_CERTIFICATE"],
  [526, "BAD_CERTIFICATE"],
  [530, "UNREACHABLE"],
])

const findProblemInMessage = (body: string): ServerProblemCode | undefined =>
  createSourceError(400, body)?.code === "SOURCE_QUOTA_EXCEEDED"
    ? "SOURCE_QUOTA_EXCEEDED"
    : PROBLEM_MESSAGES.find(([message]) => message.test(body))?.[1]

const findContentProblem = ({
  headers,
}: Response): ServerProblemCode | undefined => {
  const contentType = headers.get("Content-Type") ?? ""
  if (WEB_PAGE_TYPE.test(contentType)) {
    return "WEB_PAGE"
  }
  if (DATA_TYPE.test(contentType)) {
    return "NOT_VIDEO"
  }
  if (ARCHIVE_TYPE.test(contentType)) {
    return "ARCHIVE"
  }
  return headers.get("Content-Length") === "0" ? "EMPTY_FILE" : undefined
}

const findStatusProblem = ({
  status,
  headers,
}: Response): ServerProblemCode => {
  if (headers.get("cf-mitigated") === "challenge") {
    return "BROWSER_CHECK"
  }
  if (EMPTY_RANGE.test(headers.get("Content-Range") ?? "")) {
    return "EMPTY_FILE"
  }
  return PROBLEM_STATUSES.get(status) ?? (status >= 500 ? "DOWN" : "UNKNOWN")
}

const readMessage = (response: Response): Promise<string> =>
  readBoundedResponseText(response, {
    maximumResponseBytes: ERROR_PAGE_LIMIT_BYTES,
  }).catch(() => "")

export const findAnswerProblem = async (
  response: Response
): Promise<ServerProblemCode | undefined> => {
  const isFileAnswer = response.status === 200 || response.status === 206
  const problem = isFileAnswer
    ? findContentProblem(response)
    : findStatusProblem(response)
  if (!problem || problem === "ARCHIVE") {
    await response.body?.cancel()
    return problem
  }
  return findProblemInMessage(await readMessage(response)) ?? problem
}

const REQUEST_PROBLEMS: ReadonlyMap<string, ServerProblemCode> = new Map([
  ["TOO_MANY_REDIRECTS", "TOO_MANY_REDIRECTS"],
  ["INVALID_REDIRECT", "DOWN"],
  ["INVALID_URL", "LINK_INVALID"],
  ["UNSAFE_DESTINATION", "LINK_INVALID"],
])

export const findRequestProblem = (error: unknown): ServerProblemCode => {
  if (error instanceof OutboundHttpError) {
    return REQUEST_PROBLEMS.get(error.code) ?? "UNREACHABLE"
  }
  return error instanceof Error && error.name === "TimeoutError"
    ? SOURCE_TIMEOUT_CODE
    : "UNREACHABLE"
}
