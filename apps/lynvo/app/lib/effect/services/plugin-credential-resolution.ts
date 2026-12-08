import type {
  HttpBasicAuth,
  PluginMetadata,
} from "@dg02002/lynvo-plugin-server-protocol"
import { Effect } from "effect"
import { isCredentialRequiredErrorCode } from "~shared/extraction-error-codes"

import { getPluginCredentialByDomainForService } from "../../../../workers/d1/plugin-domains"
import { parseHttpBasicCredential } from "../../plugins/http-basic-credential"
import { ExtractionError } from "../errors"
import { requireDatabaseEffectAs } from "../require-database"
import type { MetadataResult } from "./extraction-types"
import type { PluginCredentialVaultContract } from "./plugin-credential-vault"

export interface ResolvedPluginCredential {
  readonly password?: string
  readonly basicAuth?: HttpBasicAuth
}

export interface ResolvePluginCredentialOptions {
  readonly environment: Env
  readonly targetUrl: string
  readonly userId: string
  readonly pluginServerId: string
  readonly plugin: PluginMetadata
  readonly inlineBasicAuth?: HttpBasicAuth
}

export const resolvePluginCredential = Effect.fn(
  "PluginCredentialResolution.resolvePluginCredential"
)(function* (
  credentialVault: PluginCredentialVaultContract,
  options: ResolvePluginCredentialOptions
): Effect.fn.Return<ResolvedPluginCredential, ExtractionError> {
  if (!options.plugin.credential) {
    return {}
  }
  if (
    options.plugin.credential.kind === "http-basic" &&
    options.inlineBasicAuth
  ) {
    return { basicAuth: options.inlineBasicAuth }
  }

  const database = yield* requireDatabaseEffectAs(
    options.environment,
    (error) =>
      new ExtractionError({
        message: error.message,
        url: options.targetUrl,
      }),
    "Stored Plugin credentials are unavailable."
  )

  const domain = new URL(options.targetUrl).hostname
  const encryptedCredential = yield* Effect.tryPromise({
    try: () =>
      getPluginCredentialByDomainForService(database, options.userId, {
        domain,
        pluginServerId: options.pluginServerId,
      }),
    catch: (cause) =>
      new ExtractionError({
        message:
          cause instanceof Error
            ? cause.message
            : "Stored Plugin credentials are unavailable.",
        url: options.targetUrl,
      }),
  }).pipe(
    Effect.mapError(
      (error) =>
        new ExtractionError({
          message: error.message,
          url: options.targetUrl,
        })
    )
  )
  if (encryptedCredential?.pluginId !== options.plugin.id) {
    if (options.plugin.credential.required) {
      return yield* new ExtractionError({
        message: "Required Plugin credential is unavailable.",
        url: options.targetUrl,
      })
    }
    return {}
  }

  const credential = yield* credentialVault
    .decrypt(encryptedCredential, {
      userId: options.userId,
      pluginServerId: options.pluginServerId,
      pluginId: options.plugin.id,
      domain,
    })
    .pipe(
      Effect.mapError(
        (error) =>
          new ExtractionError({
            message: error.message,
            url: options.targetUrl,
          })
      )
    )
  if (options.plugin.credential.kind === "domain-password") {
    return { password: credential }
  }
  const basicAuth = yield* Effect.try({
    try: () => parseHttpBasicCredential(credential),
    catch: () =>
      new ExtractionError({
        message: "Stored HTTP Basic Auth credential is invalid",
        url: options.targetUrl,
      }),
  })
  return { basicAuth }
})

/**
 * Names the Plugin that recognized the URL on a sign-in failure, so the Saved
 * link can ask for its credentials instead of only reporting the failure.
 */
export const attachCredentialSource = (
  error: ExtractionError,
  metadata: MetadataResult | undefined
): ExtractionError => {
  if (
    !isCredentialRequiredErrorCode(error.message) ||
    !metadata?.pluginServerId ||
    !metadata.pluginId ||
    !metadata.sourceCredentialKind
  ) {
    return error
  }
  return new ExtractionError({
    message: error.message,
    url: error.url,
    detail: error.detail,
    status: error.status,
    credentialSource: {
      pluginServerId: metadata.pluginServerId,
      pluginId: metadata.pluginId,
      pluginName: metadata.pluginName,
      sourceName: metadata.sourceName,
      sourceIconUrl: metadata.sourceIconUrl,
      sourceCredentialKind: metadata.sourceCredentialKind,
    },
  })
}
