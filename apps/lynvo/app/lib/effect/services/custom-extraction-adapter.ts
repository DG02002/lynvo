import type { HttpBasicAuth } from "@dg02002/lynvo-plugin-server-protocol"
import { Effect, Result } from "effect"

import { getD1Database } from "../../../../workers/d1/db"
import { recordPluginServerVerificationFailure } from "../../../../workers/d1/plugin-servers"
import { isExtractionError, ValidationError } from "../errors"
import type { ExtractionError } from "../errors"
import {
  discoverCustomPlugin,
  extractFromCustomPluginServer,
  getCustomPlugin,
  getCustomPluginServerMetadata,
  selectCustomPluginServer,
} from "./custom-plugin-server-adapter"
import type {
  ExtractionResult,
  MetadataResult,
  RegisteredPluginServer,
} from "./extraction-types"
import {
  attachCredentialSource,
  resolvePluginCredential,
} from "./plugin-credential-resolution"
import type { PluginCredentialVaultContract } from "./plugin-credential-vault"

export interface CustomExtractionAdapterOptions {
  readonly environment: Env
  readonly targetUrl: string
  readonly userId: string
  readonly requestId: string
  readonly pluginServerId?: string
  readonly pluginId?: string
  readonly kind: "source" | "node"
  readonly inlineBasicAuth?: HttpBasicAuth
  /** Decrypted account-level proxy key for proxy-enabled servers. */
  readonly proxyToken?: string
}

// Discovery asks the Plugin Server which plugin owns a URL. The answer is
// stable for one manifest, so retries of the same extraction reuse it
// instead of repeating the network hop; a refreshed manifest invalidates
// the entry because the server may have changed its answer.
const DISCOVERY_CACHE_MAX_ENTRIES = 512

interface CachedPluginDiscovery {
  readonly manifest: string
  readonly pluginId: string | undefined
}

const pluginDiscoveryCache = new Map<string, CachedPluginDiscovery>()

const pluginDiscoveryCacheKey = (
  pluginServerId: string,
  targetUrl: string
): string => `${pluginServerId}\n${targetUrl}`

const readCachedPluginDiscovery = (
  pluginServer: RegisteredPluginServer,
  targetUrl: string
): CachedPluginDiscovery | undefined => {
  const cached = pluginDiscoveryCache.get(
    pluginDiscoveryCacheKey(pluginServer.id, targetUrl)
  )
  return cached?.manifest === pluginServer.manifest ? cached : undefined
}

const rememberPluginDiscovery = (
  pluginServer: RegisteredPluginServer,
  targetUrl: string,
  pluginId: string | undefined
): void => {
  const key = pluginDiscoveryCacheKey(pluginServer.id, targetUrl)
  if (!pluginDiscoveryCache.has(key)) {
    if (pluginDiscoveryCache.size >= DISCOVERY_CACHE_MAX_ENTRIES) {
      const oldestKey = pluginDiscoveryCache.keys().next().value
      if (oldestKey !== undefined) {
        pluginDiscoveryCache.delete(oldestKey)
      }
    }
  }
  pluginDiscoveryCache.set(key, {
    manifest: pluginServer.manifest,
    pluginId,
  })
}

const selectCustomPlugin = Effect.fn(
  "CustomExtractionAdapter.selectCustomPlugin"
)(function* (
  pluginServers: ReadonlyArray<RegisteredPluginServer>,
  options: CustomExtractionAdapterOptions
) {
  const pluginServer = yield* selectCustomPluginServer(
    pluginServers,
    options.targetUrl,
    options.pluginServerId
  )
  if (!pluginServer) {
    return undefined
  }
  let plugin = yield* getCustomPlugin(
    pluginServer,
    options.targetUrl,
    options.pluginId
  )
  if (!plugin && !options.pluginId && options.kind === "source") {
    let discoveredPluginId: string | undefined
    const cachedDiscovery = readCachedPluginDiscovery(
      pluginServer,
      options.targetUrl
    )
    if (cachedDiscovery) {
      discoveredPluginId = cachedDiscovery.pluginId
    } else {
      const discovery = yield* discoverCustomPlugin({
        pluginServer,
        targetUrl: options.targetUrl,
        basicAuth: options.inlineBasicAuth,
        requestId: options.requestId,
      })
      discoveredPluginId = discovery?.matched ? discovery.pluginId : undefined
      // Cache a "no plugin" answer (undefined) too — whether the server
      // answered matched:false or discovery is unsupported, retries of a
      // URL this manifest cannot route must not repeat the discover hop.
      rememberPluginDiscovery(
        pluginServer,
        options.targetUrl,
        discoveredPluginId
      )
    }
    if (discoveredPluginId) {
      plugin = yield* getCustomPlugin(
        pluginServer,
        options.targetUrl,
        discoveredPluginId
      )
    }
  }
  if (options.pluginId && !plugin) {
    return yield* new ValidationError({
      message: "The saved Plugin is unavailable.",
    })
  }
  return { pluginServer, plugin }
})

export const extractWithCustomPluginServer = Effect.fn(
  "CustomExtractionAdapter.extract"
)(function* (
  credentialVault: PluginCredentialVaultContract,
  pluginServers: ReadonlyArray<RegisteredPluginServer>,
  options: CustomExtractionAdapterOptions
): Effect.fn.Return<
  ExtractionResult | undefined,
  ExtractionError | ValidationError
> {
  const route = yield* selectCustomPlugin(pluginServers, options)
  if (!route) {
    return undefined
  }
  const credentials = route.plugin
    ? yield* resolvePluginCredential(credentialVault, {
        environment: options.environment,
        targetUrl: options.targetUrl,
        userId: options.userId,
        pluginServerId: route.pluginServer.id,
        plugin: route.plugin,
        inlineBasicAuth: options.inlineBasicAuth,
      })
    : {}
  const outcome = yield* Effect.result(
    extractFromCustomPluginServer({
      pluginServer: route.pluginServer,
      targetUrl: options.targetUrl,
      kind: options.kind,
      credentials: { pluginId: route.plugin?.id, ...credentials },
      proxyToken: options.proxyToken,
      requestId: options.requestId,
      source: route.plugin,
    })
  )
  if (Result.isFailure(outcome)) {
    tripCircuitBreakerOnTransportFailure(
      options,
      route.pluginServer.id,
      outcome.failure
    )
    if (outcome.failure._tag === "ExtractionError" && route.plugin) {
      return yield* Effect.fail(
        attachCredentialSource(
          outcome.failure,
          yield* getCustomPluginServerMetadata(
            route.pluginServer,
            options.targetUrl,
            route.plugin.id
          )
        )
      )
    }
    return yield* Effect.fail(outcome.failure)
  }
  return outcome.success
})

/**
 * Transport-level custom server failures (timeouts, 5xx) mark the server
 * down so subsequent extractions deroute to other matching servers instead
 * of pinning a worker on a hanging origin. Content-level failures and rate
 * limits do not trip the breaker; background refresh re-verifies and
 * restores the server automatically.
 */
const tripCircuitBreakerOnTransportFailure = (
  options: CustomExtractionAdapterOptions,
  pluginServerId: string,
  error: ExtractionError | ValidationError
): void => {
  if (
    !isExtractionError(error) ||
    error.message !== "TEMPORARY_FAILURE" ||
    !options.userId
  ) {
    return
  }
  const database = getD1Database(options.environment)
  if (!database) {
    return
  }
  void recordPluginServerVerificationFailure(database, options.userId, {
    id: pluginServerId,
    now: Date.now(),
    realtime: options.environment.USER_REALTIME_ROOM,
  }).catch(() => undefined)
}

export const getCustomRouteMetadata = Effect.fn(
  "CustomExtractionAdapter.getMetadata"
)(function* (
  pluginServers: ReadonlyArray<RegisteredPluginServer>,
  options: CustomExtractionAdapterOptions
): Effect.fn.Return<
  MetadataResult | undefined,
  ExtractionError | ValidationError
> {
  const route = yield* selectCustomPlugin(pluginServers, options)
  if (!route) {
    return undefined
  }
  return yield* getCustomPluginServerMetadata(
    route.pluginServer,
    options.targetUrl,
    route.plugin?.id
  )
})
