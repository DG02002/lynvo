import {
  createNodeExtractRequest,
  createSourceExtractRequest,
  discoverResponseSchema,
  extractErrorSchema,
  PROTOCOL_VERSION,
  parseExtractSuccessContract,
  parsePluginServerManifestContract,
  parseUsageResponseContract,
  verifyErrorSchema,
  verifySuccessSchema,
} from "@dg02002/lynvo-plugin-server-protocol"
import type {
  ExtractSuccessResponse,
  DiscoverResponse,
  ExtractRequest,
  JsonValue,
  PluginServerManifest,
  HttpBasicAuth,
  ProxyCredential,
  UsageResponse,
} from "@dg02002/lynvo-plugin-server-protocol"
import { enrichEvent } from "@dg02002/lynvo-plugin-server-protocol/wide-event"

import { createOutboundHttpTransport } from "./outbound-http"

const PLUGIN_SERVER_REQUEST_TIMEOUT_MS = 20_000
const EXTRACT_REQUEST_TIMEOUT_MS = 45_000

export interface PluginServerClientOptions {
  apiKey?: string
  requestId?: string
  operationId?: string
  signal?: AbortSignal
  timeoutMs?: number
}

export interface PluginServerRequestOptions extends PluginServerClientOptions {
  pluginId?: string
  password?: string
  basicAuth?: HttpBasicAuth
  proxy?: ProxyCredential
  resumeNodeId?: string
}

export interface PluginServerFailureDetails {
  code: string
  message: string
  status?: number
  retryAfterSeconds?: number
  isAnswer?: boolean
}

export class PluginServerClientError extends Error {
  readonly code: string
  readonly status?: number
  readonly retryAfterSeconds?: number
  readonly isAnswer: boolean

  constructor(details: PluginServerFailureDetails) {
    super(details.message)
    this.name = "PluginServerClientError"
    this.code = details.code
    this.status = details.status
    this.retryAfterSeconds = details.retryAfterSeconds
    this.isAnswer = details.isAnswer === true
  }
}

const parseJson = async (response: Response): Promise<JsonValue> => {
  try {
    const data = await response.json()
    return data as JsonValue
  } catch {
    throw new PluginServerClientError({
      code: "PROTOCOL_MISMATCH",
      message: "Plugin Server returned malformed JSON.",
      status: response.status,
    })
  }
}

const throwResponseFailure = (value: unknown, status: number): never => {
  const extractError = extractErrorSchema.decode(value)
  if (extractError.ok) {
    throw new PluginServerClientError({
      code: extractError.success.error.code,
      message: extractError.success.error.message,
      status,
      retryAfterSeconds: extractError.success.error.retryAfterSeconds,
      isAnswer: true,
    })
  }
  const verifyError = verifyErrorSchema.decode(value)
  throw new PluginServerClientError({
    code: verifyError.ok ? verifyError.success.error.code : "PROTOCOL_MISMATCH",
    message: verifyError.ok
      ? verifyError.success.error.message
      : `Plugin Server request failed with HTTP ${status}.`,
    status,
  })
}

export const createExtractRequest = (
  target: { readonly kind: "source" | "node"; readonly url: string },
  options: PluginServerRequestOptions
): ExtractRequest => {
  const shared = {
    password: options.password,
    basicAuth: options.basicAuth,
    pluginId: options.pluginId,
    proxy: options.proxy,
  }
  return target.kind === "source" && !options.resumeNodeId
    ? createSourceExtractRequest({ sourceUrl: target.url, ...shared })
    : createNodeExtractRequest({
        nodeUrl: target.url,
        resourceId: options.resumeNodeId,
        ...shared,
      })
}

export class PluginServerClient {
  private readonly baseUrl: string

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, "")
  }

  private request = async (
    pathname: string,
    init: RequestInit,
    options: PluginServerClientOptions
  ): Promise<Response> => {
    const headers = new Headers(init.headers)
    headers.set("x-lynvo-protocol-version", PROTOCOL_VERSION)
    if (options.apiKey) {
      headers.set("Authorization", `Bearer ${options.apiKey}`)
    }
    if (options.requestId) {
      headers.set("x-request-id", options.requestId)
    }
    if (options.operationId) {
      headers.set("x-operation-id", options.operationId)
    }
    try {
      return await createOutboundHttpTransport({
        allowLocalDevelopment: import.meta.env.DEV,
      }).fetch(`${this.baseUrl}${pathname}`, {
        ...init,
        headers,
        signal: options.signal,
        protectedOrigin: new URL(this.baseUrl).origin,
        timeoutMs: options.timeoutMs ?? PLUGIN_SERVER_REQUEST_TIMEOUT_MS,
      })
    } catch (error) {
      if (error instanceof PluginServerClientError) {
        throw error
      }
      throw new PluginServerClientError({
        code: "TEMPORARY_FAILURE",
        message: "Plugin Server request failed.",
      })
    }
  }

  getManifest = async (
    options: PluginServerClientOptions = {}
  ): Promise<PluginServerManifest> => {
    const response = await this.request("/manifest", { method: "GET" }, options)
    const value = await parseJson(response)
    if (!response.ok) {
      throwResponseFailure(value, response.status)
    }
    const parsed = parsePluginServerManifestContract(value)
    if (!parsed.ok || !parsed.value) {
      throw new PluginServerClientError({
        code: "PROTOCOL_MISMATCH",
        message: "Plugin Server Manifest does not match protocol v2.",
      })
    }
    return parsed.value
  }

  verify = async (options: PluginServerClientOptions): Promise<void> => {
    const response = await this.request("/verify", { method: "POST" }, options)
    const value = await parseJson(response)
    if (!response.ok) {
      throwResponseFailure(value, response.status)
    }
    if (!verifySuccessSchema.decode(value).ok) {
      throw new PluginServerClientError({
        code: "PROTOCOL_MISMATCH",
        message: "Plugin Server verification response is invalid.",
      })
    }
  }

  getUsage = async (
    options: PluginServerClientOptions
  ): Promise<UsageResponse> => {
    const response = await this.request("/usage", { method: "GET" }, options)
    const value = await parseJson(response)
    if (!response.ok) {
      throwResponseFailure(value, response.status)
    }
    const parsed = parseUsageResponseContract(value)
    if (!parsed.ok || !parsed.value) {
      throw new PluginServerClientError({
        code: "PROTOCOL_MISMATCH",
        message: "Plugin Server usage response does not match protocol v2.",
      })
    }
    return parsed.value
  }

  discover = async (
    targetUrl: string,
    options: PluginServerClientOptions & { basicAuth?: HttpBasicAuth }
  ): Promise<DiscoverResponse> => {
    const response = await this.request(
      "/discover",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          options.basicAuth
            ? { url: targetUrl, basicAuth: options.basicAuth }
            : { url: targetUrl }
        ),
      },
      options
    )
    const value = await parseJson(response)
    if (!response.ok) {
      throwResponseFailure(value, response.status)
    }
    const parsed = discoverResponseSchema.decode(value)
    if (!parsed.ok) {
      throw new PluginServerClientError({
        code: "PROTOCOL_MISMATCH",
        message: "Plugin Server discovery response does not match protocol v2.",
      })
    }
    return parsed.success
  }

  extract = async (
    target: { readonly kind: "source" | "node"; readonly url: string },
    options: PluginServerRequestOptions
  ): Promise<ExtractSuccessResponse> => {
    const startedAt = Date.now()
    const response = await this.request(
      "/extract",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createExtractRequest(target, options)),
      },
      { ...options, timeoutMs: EXTRACT_REQUEST_TIMEOUT_MS }
    )
    enrichEvent({ firstUpstreamByteMs: Date.now() - startedAt })
    const value = await parseJson(response)
    if (!response.ok) {
      throwResponseFailure(value, response.status)
    }
    const parsed = parseExtractSuccessContract(value)
    if (!parsed.ok || !parsed.value) {
      throw new PluginServerClientError({
        code: "PROTOCOL_MISMATCH",
        message: "Plugin Server response does not match protocol v2.",
      })
    }
    return parsed.value
  }
}
