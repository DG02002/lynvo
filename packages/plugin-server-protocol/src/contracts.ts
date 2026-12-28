import type { Decoder } from "./decoder.js"
import type {
  ContractIssue,
  ContractParseResult,
  ContractValidationResult,
  UsageResponse,
} from "./models.js"
import {
  extractSuccessSchema,
  pluginServerManifestSchema,
  usageResponseSchema,
  verifyErrorSchema,
} from "./schemas.js"

const issue = (path: string, message: string): ContractIssue => ({
  path,
  message,
})

const mapSchemaIssues = (failure: ContractIssue, fallback: string) => [
  issue(failure.path || fallback, failure.message),
]

const parseWith =
  <Value>(schema: Decoder<Value>, fallback: string) =>
  (value: unknown): ContractParseResult<Value> => {
    const result = schema.decode(value)
    return result.ok
      ? { ok: true, issues: [], value: result.success }
      : { ok: false, issues: mapSchemaIssues(result.issue, fallback) }
  }

const toValidation = ({
  ok,
  issues,
}: ContractParseResult<unknown>): ContractValidationResult => ({ ok, issues })

export const parsePluginServerManifestContract = parseWith(
  pluginServerManifestSchema,
  "manifest"
)

export const validatePluginServerManifestContract = (
  value: unknown
): ContractValidationResult =>
  toValidation(parsePluginServerManifestContract(value))

export const parseExtractSuccessContract = parseWith(
  extractSuccessSchema,
  "extract"
)

export const validateExtractSuccessContract = (
  value: unknown
): ContractValidationResult => toValidation(parseExtractSuccessContract(value))

const validateParsedUsageContract = (
  usage: UsageResponse
): ContractValidationResult => {
  const metricIds = new Set<string>()
  const issues: Array<ContractIssue> = []
  usage.metrics.forEach((metric, index) => {
    if (metric.used > metric.limit) {
      issues.push(
        issue(`metrics.${index}.used`, "Usage cannot exceed its finite limit.")
      )
    }
    if (metricIds.has(metric.id)) {
      issues.push(
        issue(`metrics.${index}.id`, `Duplicate metric id: ${metric.id}`)
      )
    }
    metricIds.add(metric.id)
  })

  return { ok: issues.length === 0, issues }
}

const parseUsageResponse = parseWith(usageResponseSchema, "usage")

export const parseUsageResponseContract = (
  value: unknown
): ContractParseResult<UsageResponse> => {
  const parsed = parseUsageResponse(value)
  if (!parsed.value) {
    return parsed
  }
  const validation = validateParsedUsageContract(parsed.value)
  return validation.ok ? parsed : validation
}

export const validateUsageContract = (
  value: unknown
): ContractValidationResult => toValidation(parseUsageResponseContract(value))

export const validateVerifyErrorContract = (
  value: unknown
): ContractValidationResult =>
  toValidation(parseWith(verifyErrorSchema, "verifyError")(value))

export const OPERATION_ID_HEADER = "x-operation-id"

let lastManifest: { body: string; etag: string } | undefined
const manifestTag = async (body: string) => {
  if (lastManifest?.body === body) {
    return lastManifest.etag
  }
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(body)
  )
  const etag = '"' + new Uint8Array(digest).toHex() + '"'
  lastManifest = { body, etag }
  return etag
}

export async function manifestResponse(
  request: Request,
  manifest: object
): Promise<Response> {
  const body = JSON.stringify(manifest)
  const etag = await manifestTag(body)
  const headers = {
    etag,
    "content-type": "application/json",
    "cache-control": "public, max-age=0, must-revalidate",
  }
  const matches = request.headers
    .get("if-none-match")
    ?.split(",")
    .some(
      (value) =>
        value.trim() === "*" || value.trim().replace(/^W\//u, "") === etag
    )
  return matches
    ? new Response(null, { status: 304, headers })
    : new Response(body, { headers })
}
