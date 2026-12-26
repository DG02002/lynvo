import type {
  HttpBasicAuth,
  PluginMetadata,
  PluginServerManifest,
} from "@dg02002/lynvo-plugin-server-protocol"
import { DateTime, Effect, Exit } from "effect"
import {
  isLynvoPluginServerId,
  LYNVO_PLUGIN_SERVER_ID,
} from "~shared/constants"

import { getD1Database } from "../../../../workers/d1/db"
import { getPluginDomainByDomain } from "../../../../workers/d1/plugin-domains"
import {
  MANAGED_PLUGIN_IDS,
  reserveManagedExtraction,
  settleManagedExtraction,
  UsageLimitExhaustedError,
} from "../../../../workers/d1/usage"
import type { ManagedPluginId } from "../../../../workers/d1/usage"
import {
  ExtractionError,
  getErrorMessage,
  UsageLimitError,
  ValidationError,
} from "../errors"
import { requireDatabaseEffectAs } from "../require-database"
import type { ExtractionResult, MetadataResult } from "./extraction-types"
import {
  discoverLynvoPlugin,
  extractFromLynvoPluginServer,
  findLynvoPlugin,
  getLynvoPluginServerManifest,
  getLynvoPluginServerMetadata,
} from "./lynvo-plugin-server-adapter"
import {
  attachCredentialSource,
  resolvePluginCredential,
} from "./plugin-credential-resolution"
import type { PluginCredentialVaultContract } from "./plugin-credential-vault"

export interface LynvoExtractionAdapterOptions {
  readonly environment: Env
  readonly targetUrl: string
  readonly userId: string
  readonly requestId: string
  readonly pluginServerId?: string
  readonly pluginId?: string
  readonly kind: "source" | "node"
  readonly inlineBasicAuth?: HttpBasicAuth
  readonly freezeUsage: boolean
}

export interface LynvoPluginRoute {
  readonly manifest: PluginServerManifest
  readonly plugin: PluginMetadata
}

const getExtractionOperationId = (
  options: Pick<LynvoExtractionAdapterOptions, "requestId" | "kind">
): string => `${options.requestId}:${options.kind}`

const selectLynvoPlugin = Effect.fn("LynvoExtractionAdapter.selectLynvoPlugin")(
  function* (
    options: LynvoExtractionAdapterOptions
  ): Effect.fn.Return<
    LynvoPluginRoute | undefined,
    ExtractionError | ValidationError
  > {
    if (
      options.pluginServerId &&
      !isLynvoPluginServerId(options.pluginServerId)
    ) {
      return undefined
    }
    const operationId = getExtractionOperationId(options)
    const manifest = yield* getLynvoPluginServerManifest(
      options.environment,
      options.requestId,
      operationId
    )
    const database = getD1Database(options.environment)
    const configuredDomain =
      database && !options.pluginId
        ? yield* Effect.tryPromise({
            try: () =>
              getPluginDomainByDomain(database, options.userId, {
                domain: new URL(options.targetUrl).hostname,
                pluginServerId: LYNVO_PLUGIN_SERVER_ID,
              }),
            catch: (cause) =>
              new ValidationError({
                message:
                  cause instanceof Error
                    ? cause.message
                    : "The saved Plugin configuration is unavailable.",
                details: cause,
              }),
          })
        : null
    let plugin = findLynvoPlugin({
      manifest,
      targetUrl: options.targetUrl,
      pluginId: options.pluginId ?? configuredDomain?.pluginId,
      allowProbe: false,
    })
    if (!plugin && manifest.features.discovery && options.kind === "source") {
      const discovery = yield* discoverLynvoPlugin({
        environment: options.environment,
        targetUrl: options.targetUrl,
        basicAuth: options.inlineBasicAuth,
        requestId: options.requestId,
        operationId,
      })
      if (discovery.matched) {
        plugin = findLynvoPlugin({
          manifest,
          targetUrl: options.targetUrl,
          pluginId: discovery.pluginId,
        })
      }
    }
    if (!plugin) {
      plugin = findLynvoPlugin({ manifest, targetUrl: options.targetUrl })
    }
    return plugin ? { manifest, plugin } : undefined
  }
)

const isManagedPluginId = (
  pluginIdentifier: string
): pluginIdentifier is ManagedPluginId =>
  MANAGED_PLUGIN_IDS.some(
    (managedIdentifier) => managedIdentifier === pluginIdentifier
  )

const toMeteredPluginId = (
  pluginIdentifier: string
): ManagedPluginId | undefined => {
  if (!isManagedPluginId(pluginIdentifier)) {
    return undefined
  }
  return pluginIdentifier
}

interface EnvironmentWithUsageFlags {
  readonly DISABLE_USAGE_LIMITS?: string | boolean
}

const isUsageLimitsDisabled = (
  environment: Env,
  freezeUsage: boolean
): boolean => {
  const envWithFlags: Env & EnvironmentWithUsageFlags = environment
  return (
    envWithFlags.DISABLE_USAGE_LIMITS === "true" ||
    envWithFlags.DISABLE_USAGE_LIMITS === true ||
    process.env.DISABLE_USAGE_LIMITS === "true" ||
    (import.meta.env.DEV && freezeUsage)
  )
}

export const extractWithLynvoPluginServer = Effect.fn(
  "LynvoExtractionAdapter.extract"
)(function* (
  credentialVault: PluginCredentialVaultContract,
  options: LynvoExtractionAdapterOptions
): Effect.fn.Return<
  ExtractionResult | undefined,
  ExtractionError | UsageLimitError | ValidationError
> {
  const route = yield* selectLynvoPlugin(options)
  if (!route) {
    return undefined
  }
  const credentials = yield* resolvePluginCredential(credentialVault, {
    environment: options.environment,
    targetUrl: options.targetUrl,
    userId: options.userId,
    pluginServerId: LYNVO_PLUGIN_SERVER_ID,
    plugin: route.plugin,
    inlineBasicAuth: options.inlineBasicAuth,
  })
  const meteredPluginId = toMeteredPluginId(route.plugin.id)
  const operationId = getExtractionOperationId(options)
  const extraction = extractFromLynvoPluginServer({
    environment: options.environment,
    targetUrl: options.targetUrl,
    kind: options.kind,
    credentials: { pluginId: route.plugin.id, ...credentials },
    requestId: options.requestId,
    operationId,
    source: route.plugin,
  }).pipe(
    // Matched by tag: the dev server can load two copies of the errors
    // module, so an instanceof check would miss this failure there.
    Effect.catchTag("ExtractionError", (error) =>
      Effect.fail(
        attachCredentialSource(
          error,
          getLynvoPluginServerMetadata(
            route.manifest,
            options.targetUrl,
            route.plugin.id
          )
        )
      )
    )
  )
  if (!meteredPluginId) {
    return yield* extraction
  }
  const database = yield* requireDatabaseEffectAs(
    options.environment,
    (error) =>
      new ExtractionError({
        message: error.message,
        url: options.targetUrl,
      }),
    "Managed extraction metering is unavailable."
  )
  const reservationTime = yield* DateTime.now
  yield* Effect.tryPromise({
    try: () =>
      reserveManagedExtraction(database, options.userId, {
        operationId,
        pluginId: meteredPluginId,
        usageLimitsDisabled: isUsageLimitsDisabled(
          options.environment,
          options.freezeUsage
        ),
        now: DateTime.toEpochMillis(reservationTime),
        realtime: options.environment.USER_REALTIME_ROOM,
      }),
    catch: (cause) =>
      cause instanceof UsageLimitExhaustedError
        ? new UsageLimitError({
            message: cause.message,
            retryAfterSeconds: cause.retryAfterSeconds,
          })
        : new ExtractionError({
            message:
              cause instanceof Error
                ? cause.message
                : "Managed extraction reservation failed.",
            url: options.targetUrl,
          }),
  })
  // The managed plugin server refunds its own counter when an extraction
  // fails, so Lynvo mirrors that on the user's side: only completed
  // extractions are consumed.
  return yield* extraction.pipe(
    Effect.onExit((exit) =>
      Effect.gen(function* () {
        const settlementTime = yield* DateTime.now
        const outcome = Exit.isSuccess(exit) ? "consumed" : "released"
        yield* Effect.tryPromise({
          try: () =>
            settleManagedExtraction(database, options.userId, {
              operationId,
              outcome,
              now: DateTime.toEpochMillis(settlementTime),
              realtime: options.environment.USER_REALTIME_ROOM,
            }),
          catch: (settlementError) => settlementError,
        }).pipe(
          Effect.catch((settlementError) =>
            Effect.logError("Managed extraction settlement failed", {
              operationId,
              outcome,
              error: getErrorMessage(settlementError),
            })
          )
        )
      })
    )
  )
})

export const getLynvoRouteMetadata = Effect.fn(
  "LynvoExtractionAdapter.getMetadata"
)(function* (
  options: LynvoExtractionAdapterOptions
): Effect.fn.Return<
  MetadataResult | undefined,
  ExtractionError | ValidationError
> {
  const route = yield* selectLynvoPlugin(options)
  return route
    ? getLynvoPluginServerMetadata(
        route.manifest,
        options.targetUrl,
        route.plugin.id
      )
    : undefined
})
