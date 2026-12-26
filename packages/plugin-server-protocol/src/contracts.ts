import { getLynvoManifestExtension } from "./matching.js"
import type {
  ContractIssue,
  ContractParseResult,
  ContractValidationResult,
  ExtractSuccessResponse,
  PluginServerManifest,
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

const isSupportedIconUrl = (value: string): boolean => {
  const url = URL.parse(value)
  return url !== null && /\.(?:webp|png|svg)$/iu.test(url.pathname)
}

const mapSchemaIssues = (failure: ContractIssue, fallback: string) => [
  issue(failure.path || fallback, failure.message),
]
const validateParsedPluginServerManifestContract = (
  didDeclareUsage: boolean,
  manifest: PluginServerManifest
): ContractValidationResult => {
  const issues: Array<ContractIssue> = []
  const pluginIds = new Set<string>()
  const extension = getLynvoManifestExtension(manifest)

  if (!didDeclareUsage) {
    issues.push(
      issue("usage", "Declare the mandatory authenticated /usage endpoint.")
    )
  }

  if (!manifest.pluginServerId.includes(".")) {
    issues.push(
      issue(
        "pluginServerId",
        "Use a stable namespaced id such as com.example.plugin-server to avoid collisions."
      )
    )
  }

  if (!extension) {
    return { ok: issues.length === 0, issues }
  }

  extension.plugins?.forEach((source, index) => {
    const basePath = `extensions.lynvo.plugins.${index}`
    if (pluginIds.has(source.id)) {
      issues.push(issue(`${basePath}.id`, `Duplicate source id: ${source.id}`))
    }
    pluginIds.add(source.id)

    if (source.iconUrl && !isSupportedIconUrl(source.iconUrl)) {
      issues.push(
        issue(
          `${basePath}.iconUrl`,
          "Use a direct HTTPS WebP, PNG, or SVG URL."
        )
      )
    }
    if (source.hasIcon === true && !source.iconUrl) {
      issues.push(
        issue(`${basePath}.iconUrl`, "Provide iconUrl when hasIcon is true.")
      )
    }
    if (source.hasIcon === false && source.iconUrl) {
      issues.push(
        issue(
          `${basePath}.hasIcon`,
          "Set hasIcon to true when iconUrl is present."
        )
      )
    }
    if (!source.status) {
      issues.push(
        issue(
          `${basePath}.status`,
          "Declare active, maintenance, degraded, or down."
        )
      )
    }
    if (!source.version) {
      issues.push(issue(`${basePath}.version`, "Declare a Plugin version."))
    }
    const hasStaticMatchers =
      source.hosts.length > 0 || Boolean(source.matchers?.length)
    if (source.matchStrategy === "probe" && hasStaticMatchers) {
      issues.push(
        issue(
          `${basePath}.matchers`,
          "Probe-matched Plugins cannot declare hosts or matchers."
        )
      )
    }
    if (source.matchStrategy !== "probe" && !hasStaticMatchers) {
      issues.push(
        issue(
          `${basePath}.matchers`,
          "Declare hosts or matchers for this source."
        )
      )
    }
  })

  return {
    ok: issues.length === 0,
    issues,
  }
}

export const parsePluginServerManifestContract = (
  value: unknown
): ContractParseResult<PluginServerManifest> => {
  const didDeclareUsage =
    typeof value === "object" && value !== null && Object.hasOwn(value, "usage")
  const result = pluginServerManifestSchema.decode(value)
  if (!result.ok) {
    return {
      ok: false,
      issues: mapSchemaIssues(result.issue, "manifest"),
    }
  }
  const manifestData = result.success
  const validation = validateParsedPluginServerManifestContract(
    didDeclareUsage,
    manifestData
  )
  return validation.ok ? { ...validation, value: manifestData } : validation
}

export const validatePluginServerManifestContract = (
  value: unknown
): ContractValidationResult => {
  const parsed = parsePluginServerManifestContract(value)
  return { ok: parsed.ok, issues: parsed.issues }
}

const validateParsedExtractSuccessContract = (
  result: ExtractSuccessResponse
): ContractValidationResult => {
  const issues: Array<ContractIssue> = []

  if (
    result.plugin.pluginIconUrl &&
    !isSupportedIconUrl(result.plugin.pluginIconUrl)
  ) {
    issues.push(
      issue(
        "plugin.pluginIconUrl",
        "Use a direct HTTPS WebP, PNG, or SVG URL for Plugin icons."
      )
    )
  }

  return {
    ok: issues.length === 0,
    issues,
  }
}

export const parseExtractSuccessContract = (
  value: unknown
): ContractParseResult<ExtractSuccessResponse> => {
  const result = extractSuccessSchema.decode(value)
  if (!result.ok) {
    return {
      ok: false,
      issues: mapSchemaIssues(result.issue, "extract"),
    }
  }
  const extractData = result.success
  const validation = validateParsedExtractSuccessContract(extractData)
  return validation.ok ? { ...validation, value: extractData } : validation
}

export const validateExtractSuccessContract = (
  value: unknown
): ContractValidationResult => {
  const parsed = parseExtractSuccessContract(value)
  return { ok: parsed.ok, issues: parsed.issues }
}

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

export const parseUsageResponseContract = (
  value: unknown
): ContractParseResult<UsageResponse> => {
  const result = usageResponseSchema.decode(value)
  if (!result.ok) {
    return {
      ok: false,
      issues: mapSchemaIssues(result.issue, "usage"),
    }
  }
  const usageData = result.success
  const validation = validateParsedUsageContract(usageData)
  return validation.ok ? { ...validation, value: usageData } : validation
}

export const validateUsageContract = (
  value: unknown
): ContractValidationResult => {
  const parsed = parseUsageResponseContract(value)
  return { ok: parsed.ok, issues: parsed.issues }
}

export const validateVerifyErrorContract = (
  value: unknown
): ContractValidationResult => {
  const result = verifyErrorSchema.decode(value)
  return result.ok
    ? { ok: true, issues: [] }
    : {
        ok: false,
        issues: mapSchemaIssues(result.issue, "verifyError"),
      }
}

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
