import { Result, Schema } from "effect"
import {
  DeleteSavedLinksByIdsResponseSchema,
  type DeleteSavedLinksByIdsPayload,
  type DeleteSavedLinksByIdsResponse,
} from "~shared/api-contracts"

import {
  MutationResultSchema,
  PluginDomainListSchema,
  PluginServerListSchema,
  PluginServerUsageListSchema,
  PlayerPreferencesSchema,
  ProxyProviderStateSchema,
  RefreshProxyBalanceResponseSchema,
  RemotePollResponseSchema,
  SetProxyKeyResponseSchema,
  UserSessionListSchema,
  VersionedMutationBodySchema,
  type ActivityPayload,
  type CreatePluginDomainPayload,
  type CreatePluginServerPayload,
  type DeleteAccountPayload,
  type ExtractQuery,
  type MetadataQuery,
  type MutationResult,
  type PlayerPreferences,
  type PluginDomainList,
  type PluginServerList,
  type PluginServerUsageList,
  type ProxyProviderState,
  type RefreshProxyBalanceResponse,
  type RemotePollResponse,
  type RemotePollQuery,
  type RemoteResultPayload,
  type RemoteSendPayload,
  type SetCredentialPayload,
  type SetProxyKeyPayload,
  type SetProxyKeyResponse,
  type TogglePluginServerPayload,
  type UserSessionList,
  type VersionedMutationBody,
} from "../api-contracts"
import {
  bindSessionIdentityToUrl,
  sessionIdentityHeaders,
  type SessionIdentity,
} from "../session-identity"
import { getCsrfToken } from "../utils"

interface ApiRequestOptions {
  readonly cache?: RequestCache
  readonly includeSessionIdentityHeaders?: boolean
  readonly signal?: AbortSignal
  readonly timeoutMs?: number
}

type RequestQuery = ExtractQuery | MetadataQuery | RemotePollQuery

export type RequestOptions<Payload = undefined> = ApiRequestOptions & {
  readonly method?: "DELETE" | "GET" | "PATCH" | "POST"
  readonly headers?: Record<string, string>
  readonly payload?: Payload
  readonly query?: RequestQuery
}

type RequestParams<Name extends string> = {
  readonly params: { readonly [Key in Name]: string }
}

type PluginServerParams = RequestParams<"pluginServerId">
type PluginDomainParams = RequestParams<"domainId">
type SessionParams = RequestParams<"sessionId">

const apiErrorBodySchema = Schema.Struct({
  _tag: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
  retryAfterSeconds: Schema.optional(Schema.Number),
})

type ApiErrorBody = typeof apiErrorBodySchema.Type

type JsonResponse = typeof Schema.Json.Type

const decodeApiErrorBody = (value: JsonResponse | undefined) => {
  if (value === undefined) {
    return undefined
  }
  const decoded = Schema.decodeUnknownResult(apiErrorBodySchema)(value)
  return Result.isSuccess(decoded) ? decoded.success : undefined
}

const readErrorMessage = (
  body: ApiErrorBody | undefined,
  status: number
): string => body?.message ?? `Request failed with status ${status}`

export class ApiClientError extends Error {
  _tag: string
  readonly status: number
  readonly headers: Headers
  readonly body: ApiErrorBody | undefined
  readonly retryAfterSeconds: number | undefined

  constructor({
    body,
    response,
  }: {
    readonly body: ApiErrorBody | undefined
    readonly response: Response
  }) {
    super(readErrorMessage(body, response.status))
    this.name = "ApiClientError"
    this.status = response.status
    this.headers = response.headers
    this.body = body
    this._tag = body?._tag ?? "ApiClientError"
    this.retryAfterSeconds = body?.retryAfterSeconds
  }
}

const appendQuery = (path: string, query: RequestQuery | undefined): string => {
  if (!query) {
    return path
  }
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) {
      params.set(key, value)
    }
  }
  const serialized = params.toString()
  return serialized ? `${path}?${serialized}` : path
}

const resolveRequestUrl = (path: string): string =>
  globalThis.location === undefined
    ? path
    : new URL(path, globalThis.location.href).toString()

const readJson = async (
  response: Response
): Promise<JsonResponse | undefined> => {
  const value = await response.json().catch(() => undefined)
  // SAFETY: the same-origin API contract returns JSON values in every response body.
  return value as JsonResponse | undefined
}

export const requestJson = async <ResponseBody, Payload = undefined>(
  path: string,
  options: RequestOptions<Payload>,
  schema: Schema.ConstraintDecoder<ResponseBody>
): Promise<ResponseBody> => {
  const { method = "GET", headers, query, ...requestOptions } = options
  const requestHeaders = { ...headers }
  if (
    !Object.keys(requestHeaders).some((key) => key.toLowerCase() === "accept")
  ) {
    requestHeaders.Accept = "application/json"
  }
  if (method !== "GET") {
    requestHeaders["X-CSRF-Token"] = getCsrfToken() || ""
  }
  const response = await requestSameOrigin(
    resolveRequestUrl(appendQuery(path, query)),
    { ...requestOptions, method, headers: requestHeaders }
  )
  const body = await readJson(response)
  if (!response.ok) {
    throw new ApiClientError({ body: decodeApiErrorBody(body), response })
  }
  return Schema.decodeUnknownSync(schema)(body)
}

export const requestSameOrigin = async <Payload = undefined>(
  path: string,
  {
    cache,
    method = "GET",
    headers,
    payload,
    query,
    signal,
    timeoutMs,
    includeSessionIdentityHeaders = true,
  }: RequestOptions<Payload> = {}
): Promise<Response> => {
  const requestHeaders: Record<string, string> = {}
  if (includeSessionIdentityHeaders) {
    Object.assign(requestHeaders, sessionIdentityHeaders())
  }
  Object.assign(requestHeaders, headers)

  if (payload !== undefined) {
    requestHeaders["Content-Type"] = "application/json"
  }

  const requestInit: RequestInit = {
    method,
    credentials: "same-origin",
  }
  if (cache !== undefined) {
    requestInit.cache = cache
  }
  if (Object.keys(requestHeaders).length > 0) {
    requestInit.headers = requestHeaders
  }
  if (payload !== undefined) {
    requestInit.body = JSON.stringify(payload)
  }
  const timeoutSignal =
    timeoutMs === undefined ? undefined : AbortSignal.timeout?.(timeoutMs)
  const requestSignal =
    signal && timeoutSignal
      ? AbortSignal.any([signal, timeoutSignal])
      : (signal ?? timeoutSignal)
  if (requestSignal !== undefined) {
    requestInit.signal = requestSignal
  }
  const requestPath = appendQuery(path, query)
  return await fetch(requestPath, requestInit)
}

type NoStoreSessionIdentityRequestOptions<Payload = undefined> = Omit<
  RequestOptions<Payload>,
  "cache" | "includeSessionIdentityHeaders" | "query"
> & {
  readonly identity?: SessionIdentity
}

export const requestNoStoreSameOriginWithSessionIdentity = <
  Payload = undefined,
>(
  path: string,
  { identity, ...options }: NoStoreSessionIdentityRequestOptions<Payload> = {}
): Promise<Response> => {
  const resolvedPath = resolveRequestUrl(path)
  const requestPath =
    globalThis.location === undefined
      ? resolvedPath
      : bindSessionIdentityToUrl(new URL(resolvedPath), identity).toString()
  return requestSameOrigin(requestPath, {
    ...options,
    cache: "no-store",
    includeSessionIdentityHeaders: false,
  })
}

type MutationOptions<ResponseBody, Payload> = {
  readonly payload?: Payload
  readonly schema: Schema.ConstraintDecoder<ResponseBody>
}

const mutation = <ResponseBody, Payload = undefined>(
  path: string,
  method: "DELETE" | "PATCH" | "POST",
  { payload, schema }: MutationOptions<ResponseBody, Payload>
) => requestJson<ResponseBody, Payload>(path, { method, payload }, schema)

type PluginServerToggleInput = PluginServerParams & {
  readonly payload: TogglePluginServerPayload
}

const togglePluginServer = <ResponseBody>(
  suffix: string,
  input: PluginServerToggleInput,
  schema: Schema.ConstraintDecoder<ResponseBody>
): Promise<ResponseBody> =>
  mutation<ResponseBody, TogglePluginServerPayload>(
    `/api/plugin-servers/${encodeURIComponent(input.params.pluginServerId)}/${suffix}`,
    "POST",
    { payload: input.payload, schema }
  )

export const client = {
  pluginServers: {
    list: (): Promise<PluginServerList> =>
      requestJson<PluginServerList>(
        "/api/plugin-servers",
        {},
        PluginServerListSchema
      ),
    usage: (): Promise<PluginServerUsageList> =>
      requestJson<PluginServerUsageList>(
        "/api/plugin-servers/usage",
        {},
        PluginServerUsageListSchema
      ),
    create: (input: {
      readonly payload: CreatePluginServerPayload
    }): Promise<VersionedMutationBody> =>
      mutation<VersionedMutationBody, CreatePluginServerPayload>(
        "/api/plugin-servers",
        "POST",
        { payload: input.payload, schema: VersionedMutationBodySchema }
      ),
    toggle: (input: PluginServerToggleInput): Promise<VersionedMutationBody> =>
      togglePluginServer("toggle", input, VersionedMutationBodySchema),
    toggleProxy: (
      input: PluginServerToggleInput
    ): Promise<VersionedMutationBody> =>
      togglePluginServer("proxy/toggle", input, VersionedMutationBodySchema),
    refresh: (input: PluginServerParams): Promise<VersionedMutationBody> =>
      mutation<VersionedMutationBody>(
        `/api/plugin-servers/${encodeURIComponent(input.params.pluginServerId)}/refresh`,
        "POST",
        { schema: VersionedMutationBodySchema }
      ),
    delete: (input: PluginServerParams): Promise<VersionedMutationBody> =>
      mutation<VersionedMutationBody>(
        `/api/plugin-servers/${encodeURIComponent(input.params.pluginServerId)}`,
        "DELETE",
        { schema: VersionedMutationBodySchema }
      ),
  },
  proxy: {
    state: (): Promise<ProxyProviderState> =>
      requestJson<ProxyProviderState>(
        "/api/proxy",
        {},
        ProxyProviderStateSchema
      ),
    setKey: (input: {
      readonly payload: SetProxyKeyPayload
    }): Promise<SetProxyKeyResponse> =>
      mutation<SetProxyKeyResponse, SetProxyKeyPayload>(
        "/api/proxy/key",
        "POST",
        {
          payload: input.payload,
          schema: SetProxyKeyResponseSchema,
        }
      ),
    refreshBalance: (): Promise<RefreshProxyBalanceResponse> =>
      mutation<RefreshProxyBalanceResponse>(
        "/api/proxy/balance/refresh",
        "POST",
        { schema: RefreshProxyBalanceResponseSchema }
      ),
  },
  pluginDomains: {
    list: (): Promise<PluginDomainList> =>
      requestJson<PluginDomainList>(
        "/api/plugin-domains",
        {},
        PluginDomainListSchema
      ),
    create: (input: {
      readonly payload: CreatePluginDomainPayload
    }): Promise<VersionedMutationBody> =>
      mutation<VersionedMutationBody, CreatePluginDomainPayload>(
        "/api/plugin-domains",
        "POST",
        { payload: input.payload, schema: VersionedMutationBodySchema }
      ),
    setCredential: (
      input: PluginDomainParams & {
        readonly payload: SetCredentialPayload
      }
    ): Promise<VersionedMutationBody> =>
      mutation<VersionedMutationBody, SetCredentialPayload>(
        `/api/plugin-domains/${encodeURIComponent(input.params.domainId)}/credential`,
        "PATCH",
        { payload: input.payload, schema: VersionedMutationBodySchema }
      ),
    delete: (input: PluginDomainParams): Promise<VersionedMutationBody> =>
      mutation<VersionedMutationBody>(
        `/api/plugin-domains/${encodeURIComponent(input.params.domainId)}`,
        "DELETE",
        { schema: VersionedMutationBodySchema }
      ),
  },
  remote: {
    send: (input: {
      readonly payload: RemoteSendPayload
    }): Promise<VersionedMutationBody> =>
      mutation<VersionedMutationBody, RemoteSendPayload>(
        "/api/remote/send",
        "POST",
        {
          payload: input.payload,
          schema: VersionedMutationBodySchema,
        }
      ),
    pollInbox: (input: {
      readonly query: RemotePollQuery
    }): Promise<RemotePollResponse> =>
      requestJson<RemotePollResponse>(
        "/api/remote/inbox",
        { query: input.query },
        RemotePollResponseSchema
      ),
    reportResult: (input: {
      readonly payload: RemoteResultPayload
    }): Promise<VersionedMutationBody> =>
      mutation<VersionedMutationBody, RemoteResultPayload>(
        "/api/remote/result",
        "POST",
        { payload: input.payload, schema: VersionedMutationBodySchema }
      ),
  },
  savedLinks: {
    deleteMany: (input: {
      readonly payload: DeleteSavedLinksByIdsPayload
      readonly timeoutMs?: number
    }): Promise<DeleteSavedLinksByIdsResponse> =>
      requestJson<DeleteSavedLinksByIdsResponse, DeleteSavedLinksByIdsPayload>(
        "/api/data/links/delete-many",
        {
          method: "POST",
          payload: input.payload,
          timeoutMs: input.timeoutMs,
        },
        DeleteSavedLinksByIdsResponseSchema
      ),
  },
  settings: {
    touchActivity: (input: {
      readonly payload: ActivityPayload
    }): Promise<MutationResult> =>
      mutation<MutationResult, ActivityPayload>(
        "/api/settings/activity",
        "POST",
        { payload: input.payload, schema: MutationResultSchema }
      ),
    getPlayerPreferences: (): Promise<PlayerPreferences> =>
      requestJson<PlayerPreferences>(
        "/api/settings/player",
        {},
        PlayerPreferencesSchema
      ),
    updatePlayerPreferences: (input: {
      readonly payload: PlayerPreferences
    }): Promise<VersionedMutationBody> =>
      mutation<VersionedMutationBody, PlayerPreferences>(
        "/api/settings/player",
        "PATCH",
        { payload: input.payload, schema: VersionedMutationBodySchema }
      ),
    listSessions: (): Promise<UserSessionList> =>
      requestJson<UserSessionList>(
        "/api/settings/security/sessions",
        {},
        UserSessionListSchema
      ),
    revokeSession: (input: SessionParams): Promise<MutationResult> =>
      mutation<MutationResult>(
        `/api/settings/security/sessions/${encodeURIComponent(input.params.sessionId)}`,
        "DELETE",
        { schema: MutationResultSchema }
      ),
    revokeAllSessions: (): Promise<MutationResult> =>
      mutation<MutationResult>("/api/settings/security/sessions", "DELETE", {
        schema: MutationResultSchema,
      }),
    deleteAccount: (input: {
      readonly payload: DeleteAccountPayload
    }): Promise<MutationResult> =>
      mutation<MutationResult, DeleteAccountPayload>(
        "/api/settings/security/account",
        "DELETE",
        { payload: input.payload, schema: MutationResultSchema }
      ),
  },
}
