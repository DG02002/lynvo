import {
  manifestResponse,
  parseExtractSuccessContract,
  parsePluginServerManifestContract,
  parseUsageResponseContract,
} from "./contracts.js"
import {
  isProtocolError,
  PROTOCOL_ERROR_STATUS,
  toProtocolErrorResponse,
} from "./errors.js"
import {
  canPluginServerAttemptTarget,
  getExtractTarget,
  getMatchedPlugin,
} from "./matching.js"
import { describeExtractTarget } from "./models.js"
import type {
  DiscoverResponse,
  ExtractProtocolError,
  ExtractRequest,
  ExtractSuccessResponse,
  ExtractTarget,
  PluginServerManifest,
  PluginServerManifestFactory,
  PluginServerRuntime,
  PluginServerRuntimeManifest,
  PluginServerRuntimeOptions,
  UsageResponse,
  VerifySuccessResponse,
} from "./models.js"
import { readBoundedResponseJson, ValidatedFetchError } from "./network.js"
import { createProtocolError } from "./requests.js"
import {
  discoverRequestSchema,
  discoverResponseSchema,
  extractRequestSchema,
} from "./schemas.js"

interface ExtractExecutionOptions<Env> {
  readonly request: Request
  readonly env: Env
  readonly parsedRequest: ExtractRequest
  readonly target: ExtractTarget
}

const isManifestFactory = <Env>(
  manifest: PluginServerRuntimeManifest<Env>
): manifest is PluginServerManifestFactory<Env> =>
  typeof manifest === "function"

/** Every protocol response body this runtime serializes to JSON. */
type PluginServerResponseBody =
  | DiscoverResponse
  | ExtractProtocolError
  | ExtractSuccessResponse
  | PluginServerManifest
  | UsageResponse
  | VerifySuccessResponse

const jsonResponse = (body: PluginServerResponseBody, status = 200): Response =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } })

const protocolMismatchResponse = (message: string): Response =>
  jsonResponse(createProtocolError("PROTOCOL_MISMATCH", message), 500)

const readRequest = async (
  request: Request
): Promise<{ body: unknown } | { failure: Response }> => {
  try {
    return {
      body: await readBoundedResponseJson(request, {
        maximumResponseBytes: 65_536,
      }),
    }
  } catch (error) {
    const large =
      error instanceof ValidatedFetchError &&
      error.code === "RESPONSE_TOO_LARGE"
    return {
      failure: jsonResponse(
        createProtocolError(
          "BAD_REQUEST",
          large ? "Request exceeds 64 KiB." : "Invalid JSON body."
        ),
        large ? 413 : 400
      ),
    }
  }
}

export const createPluginServerRuntime = <Env>(
  options: PluginServerRuntimeOptions<Env>
): PluginServerRuntime<Env> => {
  const resolveManifest = async (
    request: Request,
    env: Env
  ): Promise<PluginServerManifest | undefined> => {
    const value = isManifestFactory(options.manifest)
      ? await options.manifest({ request, env })
      : options.manifest
    const parsed = parsePluginServerManifestContract(value)
    return parsed.ok && parsed.value ? parsed.value : undefined
  }

  const runHook = async (
    hook: () => Promise<void>,
    request: Request,
    env: Env
  ): Promise<void> => {
    try {
      await hook()
    } catch (error) {
      options.onError?.(error, { request, env })
    }
  }

  const authenticate = async (
    request: Request,
    env: Env
  ): Promise<Response | undefined> => {
    const isAuthenticated = await options.auth.validate({ request, env })
    return isAuthenticated
      ? undefined
      : jsonResponse(
          createProtocolError("AUTH_INVALID", "API key was rejected."),
          401
        )
  }

  const executeExtract = async ({
    request,
    env,
    parsedRequest,
    target,
  }: ExtractExecutionOptions<Env>): Promise<Response> => {
    const report = (result: ExtractSuccessResponse | ExtractProtocolError) =>
      runHook(
        async () => {
          await options.onExtractResult?.({
            request: parsedRequest,
            result,
            runtimeContext: { request, env },
          })
        },
        request,
        env
      )
    let result: ExtractSuccessResponse | ExtractProtocolError
    try {
      const extracted = await options.extract({
        request: parsedRequest,
        target,
        env,
      })
      const parsed = parseExtractSuccessContract(extracted)
      result =
        parsed.ok && parsed.value
          ? parsed.value
          : createProtocolError(
              "PROTOCOL_MISMATCH",
              "Plugin Server returned an invalid response."
            )
    } catch (error) {
      options.onError?.(error, { request, env })
      if (isProtocolError(error)) {
        await report(
          createProtocolError(
            error.code,
            error.message,
            error.retryAfterSeconds
          )
        )
        return toProtocolErrorResponse(error)
      }
      const message = Error.isError(error) ? error.message : String(error)
      result = createProtocolError(
        "TEMPORARY_FAILURE",
        message || "Failed to extract links."
      )
    }
    await report(result)
    return jsonResponse(result, "error" in result ? 500 : 200)
  }

  return {
    handleManifest: async (request, env) => {
      const manifest = await resolveManifest(request, env)
      return manifest
        ? manifestResponse(request, manifest)
        : protocolMismatchResponse(
            "Plugin Server Manifest does not match protocol v1."
          )
    },
    handleVerify: async (request, env) => {
      const authFailure = await authenticate(request, env)
      if (authFailure) {
        return authFailure
      }
      return jsonResponse({ ok: true } satisfies VerifySuccessResponse)
    },
    handleUsage: async (request, env) => {
      const authFailure = await authenticate(request, env)
      if (authFailure) {
        return authFailure
      }
      try {
        const usage = await options.usage({ request, env })
        const parsed = parseUsageResponseContract(usage)
        if (!parsed.ok || !parsed.value) {
          return jsonResponse(
            createProtocolError(
              "PROTOCOL_MISMATCH",
              "Plugin Server returned an invalid usage response."
            ),
            500
          )
        }
        return jsonResponse(parsed.value)
      } catch (error) {
        options.onError?.(error, { request, env })
        return jsonResponse(
          createProtocolError("TEMPORARY_FAILURE", "Failed to retrieve usage."),
          500
        )
      }
    },
    handleDiscover: async (request, env) => {
      const authFailure = await authenticate(request, env)
      if (authFailure) {
        return authFailure
      }
      if (!options.discover) {
        return jsonResponse(
          createProtocolError(
            "UNSUPPORTED_URL",
            "This Plugin Server does not support source discovery."
          ),
          PROTOCOL_ERROR_STATUS.UNSUPPORTED_URL
        )
      }

      const input = await readRequest(request)
      if ("failure" in input) {
        return input.failure
      }
      const { body } = input
      const parsed = discoverRequestSchema.decode(body)
      if (!parsed.ok) {
        return jsonResponse(
          createProtocolError("BAD_REQUEST", "Invalid discovery request."),
          400
        )
      }

      try {
        const result = await options.discover({
          request: parsed.success,
          targetUrl: parsed.success.url,
          env,
        })
        const parsedResult = discoverResponseSchema.decode(result)
        return parsedResult.ok
          ? jsonResponse(parsedResult.success)
          : jsonResponse(
              createProtocolError(
                "PROTOCOL_MISMATCH",
                "Plugin Server returned an invalid discovery response."
              ),
              500
            )
      } catch (error) {
        options.onError?.(error, { request, env })
        return jsonResponse(
          createProtocolError("TEMPORARY_FAILURE", "Source discovery failed."),
          PROTOCOL_ERROR_STATUS.TEMPORARY_FAILURE
        )
      }
    },
    handleExtract: async (request, env) => {
      const authFailure = await authenticate(request, env)
      if (authFailure) {
        return authFailure
      }
      const input = await readRequest(request)
      if ("failure" in input) {
        return input.failure
      }
      const { body } = input
      const parsed = extractRequestSchema.decode(body)
      if (!parsed.ok) {
        return jsonResponse(
          createProtocolError("BAD_REQUEST", "Invalid request body."),
          400
        )
      }
      const parsedRequest = parsed.success
      const target = getExtractTarget(parsedRequest)
      const manifest = await resolveManifest(request, env)
      if (!manifest) {
        return protocolMismatchResponse(
          "Plugin Server Manifest does not match protocol v1."
        )
      }
      if (
        !canPluginServerAttemptTarget(manifest, target, parsed.success.pluginId)
      ) {
        return jsonResponse(
          createProtocolError(
            target.kind === "url" ? "UNSUPPORTED_URL" : "UNSUPPORTED_TARGET",
            `Unsupported extraction target by this Plugin Server: ${describeExtractTarget(target)}`
          ),
          400
        )
      }

      const matchedPluginId =
        target.kind === "url"
          ? getMatchedPlugin(manifest, target.url)?.id
          : parsedRequest.pluginId
      await runHook(
        async () => {
          await options.onExtractAccepted?.({
            request: parsedRequest,
            target,
            manifest,
            matchedPluginId,
            runtimeContext: { request, env },
          })
        },
        request,
        env
      )
      return executeExtract({ request, env, parsedRequest, target })
    },
  }
}
