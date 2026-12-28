import {
  getLynvoManifestExtension,
  getMatchedPlugin,
  matchPluginServerUrl,
} from "@dg02002/lynvo-plugin-server-protocol"
import type {
  ExtractSuccessResponse,
  HttpBasicAuth,
  MediaNode,
  PluginMetadata,
  PluginServerManifest,
} from "@dg02002/lynvo-plugin-server-protocol"
import { enrichEvent } from "@dg02002/lynvo-plugin-server-protocol/wide-event"
import {
  isLynvoPluginServerId,
  LYNVO_PLUGIN_SERVER_ID,
} from "~shared/constants"
import {
  isCredentialRequiredErrorCode,
  SOURCE_TIMEOUT_CODE,
} from "~shared/extraction-error-codes"
import { keepVideoQualities } from "~shared/video-quality"
import type { VideoQuality } from "~shared/video-quality"

import type { ExtractedLink, MetaData } from "~/features/links/types"
import { DIRECT_MEDIA_PLUGIN_ID } from "~/lib/constants"
import {
  extractHttpBasicCredential,
  parseHttpBasicCredential,
} from "~/lib/plugins/http-basic-credential"

import {
  getPluginServerMetadata,
  mapExtractionResult,
  mapFirstPages,
} from "./extraction-results"
import type { ExtractionResult } from "./extraction-results"
import { isRequestError } from "./failure"
import { getManagedPluginServer } from "./managed-plugin-server"
import type { ManagedUsage } from "./managed-usage"
import { isSafeUrl } from "./outbound-http"
import {
  createExtractRequest,
  PluginServerClient,
  PluginServerClientError,
} from "./plugin-server-client"
import type { PluginServerRequestOptions } from "./plugin-server-client"
import { readManifest } from "./plugin-servers"
import type { PluginRegistry, PluginServerRow } from "./plugin-servers"
import type { ProxyKeys } from "./proxy"

const DISCOVERY_CACHE_LIMIT = 512
const PROXY_PROVIDER = "scrape-do"
const FIRST_ANSWER_LIMIT_MS = 20_000

export interface ExtractionInput {
  readonly url: string
  readonly kind: "source" | "node"
  readonly isFolder?: boolean
  readonly operationId: string
  readonly pluginServerId?: string
  readonly pluginId?: string
  readonly basicAuth?: HttpBasicAuth
  readonly resumeNodeId?: string
  readonly freezeUsage?: boolean
  readonly signal: AbortSignal
  readonly showFirstPages?: (links: Array<ExtractedLink>) => void
}

type CredentialSource = Pick<
  MetaData,
  | "pluginServerId"
  | "pluginId"
  | "pluginName"
  | "sourceName"
  | "sourceIconUrl"
  | "sourceCredentialKind"
>

interface ExtractionErrorDetails {
  readonly code: string
  readonly detail?: string
  readonly status?: number
  readonly retryAfterSeconds?: number
  readonly credentialSource?: CredentialSource
}

export class ExtractionError extends Error {
  readonly detail?: string
  readonly status?: number
  readonly retryAfterSeconds?: number
  readonly credentialSource?: CredentialSource

  constructor(details: ExtractionErrorDetails) {
    super(details.code)
    this.name = "ExtractionError"
    this.detail = details.detail
    this.status = details.status
    this.retryAfterSeconds = details.retryAfterSeconds
    this.credentialSource = details.credentialSource
  }
}

const limitFirstAnswer = () => {
  const { promise, reject: expire } = Promise.withResolvers<never>()
  const timer = setTimeout(
    () => expire(new ExtractionError({ code: SOURCE_TIMEOUT_CODE })),
    FIRST_ANSWER_LIMIT_MS
  )
  return { expired: promise, stop: () => clearTimeout(timer) }
}

const reject = (code: string): ExtractionError => new ExtractionError({ code })

const isExtractionError = (error: unknown): error is ExtractionError =>
  error instanceof ExtractionError

const isClientError = (error: unknown): error is PluginServerClientError =>
  error instanceof PluginServerClientError

export const toExtractionError = (error: unknown): ExtractionError => {
  if (isExtractionError(error)) {
    return error
  }
  if (isClientError(error)) {
    return new ExtractionError({
      code: error.code,
      detail: error.message,
      status: error.status,
      retryAfterSeconds: error.retryAfterSeconds,
    })
  }
  if (isRequestError(error)) {
    return new ExtractionError({
      code: error.message,
      status: error.status,
      retryAfterSeconds: error.retryAfterSeconds,
    })
  }
  return reject("TEMPORARY_FAILURE")
}

const isPluginServerFailure = (error: ExtractionError): boolean =>
  error.message === "TEMPORARY_FAILURE" ||
  error.status === 408 ||
  (error.status !== undefined &&
    error.status >= 500 &&
    error.message !== "SOURCE_UNAVAILABLE" &&
    error.message !== "PERMANENT_FAILURE")

const isCancelled = (signal: AbortSignal | undefined): boolean =>
  signal?.aborted === true &&
  !(Error.isError(signal.reason) && signal.reason.name === "TimeoutError")

export const isTransientFailure = (error: ExtractionError): boolean =>
  error.message === "SOURCE_UNAVAILABLE" || isPluginServerFailure(error)

interface Route {
  readonly serverId: string
  readonly manifest?: PluginServerManifest
  readonly plugin?: PluginMetadata
  readonly run: (
    options: PluginServerRequestOptions
  ) => Promise<ExtractSuccessResponse>
  readonly discover: () => Promise<string | undefined>
  readonly supportsBasicAuth: boolean
  readonly proxyEnabled: boolean
}

interface ManagedRun {
  readonly input: ExtractionInput
  readonly manifest: PluginServerManifest
  readonly plugin: PluginMetadata
}

const describeFirstPages = (
  manifest: PluginServerManifest,
  plugin: PluginMetadata,
  nodes: ReadonlyArray<MediaNode>
): ExtractSuccessResponse => ({
  plugin: {
    pluginServerId: manifest.pluginServerId,
    displayName: manifest.displayName,
    pluginId: plugin.id,
    pluginName: plugin.displayName,
  },
  nodes,
  extensions: { lynvo: { isIncomplete: true } },
})

const managedManifests = new Map<string, Promise<PluginServerManifest>>()

const loadManagedManifest = async (
  env: Env,
  versionId: string
): Promise<PluginServerManifest> => {
  try {
    return await getManagedPluginServer(env).manifest()
  } catch (error) {
    managedManifests.delete(versionId)
    throw error
  }
}

const readManagedManifest = (env: Env): Promise<PluginServerManifest> => {
  const { id: versionId } = env.CF_VERSION_METADATA
  const cached = managedManifests.get(versionId)
  if (cached) {
    return cached
  }
  const loading = loadManagedManifest(env, versionId)
  managedManifests.set(versionId, loading)
  return loading
}

const findPlugin = (
  manifest: PluginServerManifest,
  pluginId: string
): PluginMetadata | undefined =>
  getLynvoManifestExtension(manifest).plugins?.find(
    (plugin) => plugin.id === pluginId
  )

const findStaticPlugin = (
  manifest: PluginServerManifest,
  url: string
): PluginMetadata | undefined =>
  getLynvoManifestExtension(manifest).plugins?.find(
    (plugin) =>
      plugin.matchStrategy !== "probe" &&
      matchPluginServerUrl(url, plugin.matchers ?? [])
  )

const findProbePlugin = (
  manifest: PluginServerManifest
): PluginMetadata | undefined =>
  getLynvoManifestExtension(manifest).plugins?.find(
    (plugin) => plugin.matchStrategy === "probe"
  )

const discoverQuietly = async (route: Route): Promise<string | undefined> => {
  try {
    return await route.discover()
  } catch {
    return undefined
  }
}

const discoveries = new Map<string, string | undefined>()

const discoverOnce = async (
  key: string,
  run: () => Promise<string | undefined>
): Promise<string | undefined> => {
  if (discoveries.has(key)) {
    return discoveries.get(key)
  }
  const pluginId = await run()
  if (discoveries.size >= DISCOVERY_CACHE_LIMIT) {
    discoveries.clear()
  }
  discoveries.set(key, pluginId)
  return pluginId
}

export class Extractor {
  private readonly env: Env
  private readonly registry: PluginRegistry
  private readonly proxyKeys: ProxyKeys
  private readonly usage: ManagedUsage
  private readonly videoQualities: () => ReadonlyArray<VideoQuality>

  constructor(input: {
    readonly env: Env
    readonly registry: PluginRegistry
    readonly proxyKeys: ProxyKeys
    readonly usage: ManagedUsage
    readonly videoQualities: () => ReadonlyArray<VideoQuality>
  }) {
    this.env = input.env
    this.registry = input.registry
    this.proxyKeys = input.proxyKeys
    this.usage = input.usage
    this.videoQualities = input.videoQualities
  }

  extract = async (requested: ExtractionInput): Promise<ExtractionResult> => {
    const input = this.readInput(requested)
    const route =
      (await this.customRoute(input)) ?? (await this.managedRoute(input))
    enrichEvent({
      pluginServerId: isLynvoPluginServerId(route.serverId)
        ? LYNVO_PLUGIN_SERVER_ID
        : "custom",
      pluginId: route.plugin?.id,
    })
    const startedAt = Date.now()
    try {
      const response = await route.run({
        pluginId: route.plugin?.id,
        operationId: input.operationId,
        resumeNodeId: input.resumeNodeId,
        signal: input.signal,
        ...(await this.credentialsFor(route, input)),
        proxy: await this.proxyFor(route),
      })
      const source =
        route.plugin ??
        (route.manifest && response.plugin.pluginId
          ? findPlugin(route.manifest, response.plugin.pluginId)
          : undefined)
      const result = mapExtractionResult(response, route.serverId, source)
      return { ...result, links: this.keepWanted(result.links, input) }
    } catch (error) {
      throw await this.describeFailure(toExtractionError(error), route, input)
    } finally {
      enrichEvent({ upstreamMs: Date.now() - startedAt })
    }
  }

  private keepWanted = (
    links: Array<ExtractedLink>,
    { kind, isFolder }: ExtractionInput
  ): Array<ExtractedLink> =>
    kind === "source" || isFolder
      ? keepVideoQualities(links, this.videoQualities())
      : links

  canResolveForFree = (meta: MetaData): boolean => {
    const { pluginServerId, pluginId } = meta
    if (!pluginServerId || !pluginId || isLynvoPluginServerId(pluginServerId)) {
      return false
    }
    const server = this.registry
      .usableServers()
      .find((candidate) => candidate.id === pluginServerId)
    const manifest = server && readManifest(server.manifest)
    const plugin = manifest && findPlugin(manifest, pluginId)
    return plugin !== undefined && !plugin.proxyCreditUsage
  }

  private readInput = (requested: ExtractionInput): ExtractionInput => {
    let parsed: ReturnType<typeof extractHttpBasicCredential>
    try {
      parsed = extractHttpBasicCredential(requested.url)
    } catch {
      throw reject("Invalid or unsafe URL")
    }
    if (!isSafeUrl(parsed.url)) {
      throw reject("Invalid or unsafe URL")
    }
    return {
      ...requested,
      url: parsed.url,
      basicAuth: requested.basicAuth ?? parsed.basicAuth,
    }
  }

  private customRoute = async (
    input: ExtractionInput
  ): Promise<Route | undefined> => {
    if (isLynvoPluginServerId(input.pluginServerId)) {
      return undefined
    }
    const servers = this.registry.usableServers()
    if (input.pluginServerId) {
      const server = servers.find(({ id }) => id === input.pluginServerId)
      if (!server) {
        throw reject("The saved Plugin Server is unavailable.")
      }
      return this.serverRoute(server, input)
    }
    const candidates = servers.flatMap((server) => {
      const manifest = readManifest(server.manifest)
      return manifest && matchPluginServerUrl(input.url, manifest.matchers)
        ? [this.serverRoute(server, input)]
        : []
    })
    const [first] = candidates
    if (candidates.length < 2 || first?.plugin || input.kind === "node") {
      return first
    }
    const pluginIds = await Promise.all(
      candidates.map(async (route) =>
        route.plugin ? route.plugin.id : await discoverQuietly(route)
      )
    )
    const winner = pluginIds.findIndex((pluginId) => pluginId !== undefined)
    const route = candidates[Math.max(0, winner)]
    const pluginId = pluginIds[winner]
    return route.manifest && pluginId
      ? { ...route, plugin: findPlugin(route.manifest, pluginId) }
      : route
  }

  private serverRoute = (
    server: PluginServerRow,
    input: ExtractionInput
  ): Route => {
    const manifest = readManifest(server.manifest)
    const client = new PluginServerClient(server.base_url)
    const configured = this.registry.findDomain(
      server.id,
      new URL(input.url).hostname
    )
    const requestedId = input.pluginId ?? configured?.plugin_id
    const requested =
      manifest && requestedId ? findPlugin(manifest, requestedId) : undefined
    if (input.pluginId && !requested) {
      throw reject("The saved Plugin is unavailable.")
    }
    return {
      serverId: server.id,
      manifest,
      plugin: requested ?? (manifest && getMatchedPlugin(manifest, input.url)),
      supportsBasicAuth: manifest?.features.basicAuth === true,
      proxyEnabled:
        server.proxy_enabled === 1 &&
        manifest !== undefined &&
        getLynvoManifestExtension(manifest).proxyProvider === PROXY_PROVIDER,
      discover: async () =>
        manifest?.features.discovery
          ? await discoverOnce(
              `${server.id}\n${server.last_manifest_refresh_at}\n${input.url}`,
              async () => {
                const answer = await client.discover(input.url, {
                  apiKey: await this.registry.apiKey(server),
                  basicAuth: input.basicAuth,
                  signal: input.signal,
                })
                return answer.matched ? answer.pluginId : undefined
              }
            )
          : undefined,
      run: async (options) => {
        try {
          const response = await client.extract(input, {
            ...options,
            apiKey: await this.registry.apiKey(server),
          })
          this.registry.recordSuccess(server.id)
          return response
        } catch (error) {
          if (isClientError(error) && error.isAnswer) {
            this.registry.recordSuccess(server.id)
          } else if (
            !isCancelled(options.signal) &&
            isPluginServerFailure(toExtractionError(error))
          ) {
            this.registry.recordTransportFailure(server.id)
          }
          throw error
        }
      },
    }
  }

  private managedRoute = async (input: ExtractionInput): Promise<Route> => {
    const manifest = await readManagedManifest(this.env).catch(() => {
      throw reject("TEMPORARY_FAILURE")
    })
    const discover = async (): Promise<string | undefined> => {
      const answer = await getManagedPluginServer(this.env).discover(input.url)
      return answer.matched ? answer.pluginId : undefined
    }
    const configured = this.registry.findDomain(
      LYNVO_PLUGIN_SERVER_ID,
      new URL(input.url).hostname
    )
    const requestedId = input.pluginId ?? configured?.plugin_id
    const plugin = requestedId
      ? findPlugin(manifest, requestedId)
      : await this.matchManagedPlugin(manifest, input, discover)
    if (!plugin) {
      throw reject(
        input.pluginId
          ? "The saved Plugin is unavailable."
          : "No Plugin is available for this URL."
      )
    }
    return {
      serverId: LYNVO_PLUGIN_SERVER_ID,
      manifest,
      plugin,
      supportsBasicAuth: true,
      proxyEnabled: false,
      discover,
      run: async (options) =>
        await this.runManaged({ input, manifest, plugin }, options),
    }
  }

  private matchManagedPlugin = async (
    manifest: PluginServerManifest,
    input: ExtractionInput,
    discover: () => Promise<string | undefined>
  ): Promise<PluginMetadata | undefined> => {
    const matched = findStaticPlugin(manifest, input.url)
    if (matched) {
      return matched
    }
    const discovered =
      input.kind === "source"
        ? await discoverOnce(`managed\n${input.url}`, discover).catch(
            () => undefined
          )
        : undefined
    return (
      (discovered && findPlugin(manifest, discovered)) ||
      findProbePlugin(manifest)
    )
  }

  private runManaged = async (
    { input, manifest, plugin }: ManagedRun,
    options: PluginServerRequestOptions
  ): Promise<ExtractSuccessResponse> => {
    const isMetered =
      options.pluginId !== DIRECT_MEDIA_PLUGIN_ID &&
      !(import.meta.env.DEV && input.freezeUsage)
    if (isMetered) {
      this.usage.reserve(input.operationId)
    }
    const startedAt = Date.now()
    let firstByteAt: number | undefined
    let firstPages: ReadonlyArray<MediaNode> = []
    let succeeded = false
    const firstAnswer = limitFirstAnswer()
    try {
      const response = await Promise.race([
        getManagedPluginServer(this.env).extract(
          createExtractRequest(input, options),
          input.operationId,
          (nodes) => {
            firstAnswer.stop()
            firstByteAt ??= Date.now()
            firstPages = nodes
            input.showFirstPages?.(this.keepWanted(mapFirstPages(nodes), input))
          }
        ),
        firstAnswer.expired,
      ]).catch((error: unknown) => {
        if (firstPages.length === 0 || input.signal.aborted) {
          throw error
        }
        return describeFirstPages(manifest, plugin, firstPages)
      })
      enrichEvent({
        firstUpstreamByteMs: (firstByteAt ?? Date.now()) - startedAt,
      })
      if ("error" in response) {
        const { error } = response
        throw new ExtractionError({
          code: error.code,
          detail: error.message,
          retryAfterSeconds: error.retryAfterSeconds,
        })
      }
      succeeded = true
      return response
    } finally {
      firstAnswer.stop()
      if (isMetered) {
        this.usage.settle(input.operationId, succeeded)
      }
    }
  }

  private credentialsFor = async (
    route: Route,
    input: ExtractionInput
  ): Promise<{ password?: string; basicAuth?: HttpBasicAuth }> => {
    const credential = route.plugin?.credential
    if (!route.plugin || !credential) {
      return route.supportsBasicAuth && input.basicAuth
        ? { basicAuth: input.basicAuth }
        : {}
    }
    if (credential.kind === "http-basic" && input.basicAuth) {
      return { basicAuth: input.basicAuth }
    }
    const stored = this.registry.findDomain(
      route.serverId,
      new URL(input.url).hostname
    )
    const secret =
      stored?.plugin_id === route.plugin.id
        ? await this.registry.domainCredential(stored)
        : undefined
    if (secret === undefined) {
      if (credential.required) {
        throw reject("Required Plugin credential is unavailable.")
      }
      return {}
    }
    if (credential.kind === "domain-password") {
      return { password: secret }
    }
    try {
      return { basicAuth: parseHttpBasicCredential(secret) }
    } catch {
      throw reject("Stored HTTP Basic Auth credential is invalid")
    }
  }

  private proxyFor = async (route: Route) => {
    const token = route.proxyEnabled
      ? await this.proxyKeys.readToken()
      : undefined
    return token ? { provider: PROXY_PROVIDER, token } : undefined
  }

  private describeFailure = async (
    error: ExtractionError,
    route: Route,
    input: ExtractionInput
  ): Promise<ExtractionError> => {
    const { manifest } = route
    if (!manifest || !isCredentialRequiredErrorCode(error.message)) {
      return error
    }
    const pluginId = route.plugin?.id ?? (await discoverQuietly(route))
    const source = getPluginServerMetadata({
      manifest,
      pluginServerId: route.serverId,
      targetUrl: input.url,
      pluginId,
    })
    return source.pluginId && source.sourceCredentialKind
      ? new ExtractionError({
          code: error.message,
          detail: error.detail,
          status: error.status,
          credentialSource: {
            pluginServerId: source.pluginServerId,
            pluginId: source.pluginId,
            pluginName: source.pluginName,
            sourceName: source.sourceName,
            sourceIconUrl: source.sourceIconUrl,
            sourceCredentialKind: source.sourceCredentialKind,
          },
        })
      : error
  }
}
