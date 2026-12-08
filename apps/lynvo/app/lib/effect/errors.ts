import { Result, Schema } from "effect"
import { HttpApiSchema } from "effect/http-api"

export const getErrorMessage = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause)

export class BackendError extends Schema.TaggedError<BackendError>()(
  "BackendError",
  {
    message: Schema.String,
    cause: Schema.optional(Schema.Unknown),
  }
) {}

export class PluginDomainNotFoundError extends Schema.TaggedError<PluginDomainNotFoundError>()(
  "PluginDomainNotFoundError",
  {
    message: Schema.String,
  }
) {}

export class PluginServerUnavailableError extends Schema.TaggedError<PluginServerUnavailableError>()(
  "PluginServerUnavailableError",
  {
    message: Schema.String,
  }
) {}

export class PluginCredentialChangeSupersededError extends Schema.TaggedError<PluginCredentialChangeSupersededError>()(
  "PluginCredentialChangeSupersededError",
  {
    message: Schema.String,
  }
) {}

export class ExtractionError extends Schema.TaggedError<ExtractionError>()(
  "ExtractionError",
  {
    message: Schema.String,
    url: Schema.String,
    /** The Plugin Server's unmodified error text, kept for diagnostics. */
    detail: Schema.optional(Schema.String),
    /** HTTP status the Plugin Server responded with, when any. */
    status: Schema.optional(Schema.Number),
    /**
     * The Plugin that recognized the URL but needs domain credentials, so the
     * Saved link can ask for them instead of only reporting the failure.
     */
    credentialSource: Schema.optional(
      Schema.Struct({
        pluginServerId: Schema.String,
        pluginId: Schema.String,
        /** The Plugin Server's display name. */
        pluginName: Schema.optional(Schema.String),
        sourceName: Schema.optional(Schema.String),
        sourceIconUrl: Schema.optional(Schema.String),
        sourceCredentialKind: Schema.Literals([
          "domain-password",
          "http-basic",
        ]),
      })
    ),
  }
) {}

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- The type guard accepts an untrusted value and validates the full ExtractionError schema before narrowing it.
export const isExtractionError = (error: unknown): error is ExtractionError =>
  Result.isSuccess(Schema.decodeUnknownResult(ExtractionError)(error))

export class ValidationError extends Schema.TaggedError<ValidationError>()(
  "ValidationError",
  {
    message: Schema.String,
    details: Schema.optional(Schema.Unknown),
  }
) {}

export class UsageLimitError extends Schema.TaggedError<UsageLimitError>()(
  "UsageLimitError",
  {
    message: Schema.String,
    retryAfterSeconds: Schema.Number,
  }
) {}

export class UnauthorizedError extends Schema.TaggedError<UnauthorizedError>()(
  "UnauthorizedError",
  {
    message: Schema.String,
  }
) {}

export class NotFoundError extends Schema.TaggedError<NotFoundError>()(
  "NotFoundError",
  {
    message: Schema.String,
  }
) {}

export class CsrfError extends Schema.TaggedError<CsrfError>()("CsrfError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Unknown),
}) {}

export class PluginServerRegistrationError extends Schema.TaggedError<PluginServerRegistrationError>()(
  "PluginServerRegistrationError",
  {
    message: Schema.String,
    details: Schema.optional(Schema.Unknown),
  }
) {}

export class ProxyProviderError extends Schema.TaggedError<ProxyProviderError>()(
  "ProxyProviderError",
  {
    message: Schema.String,
    details: Schema.optional(Schema.Unknown),
  }
) {}

const ensureTerminalPeriod = (message: string): string =>
  message.endsWith(".") ? message : `${message}.`

export const toPluginServerRegistrationError = (
  error: Pick<BackendError, "message">
) =>
  new PluginServerRegistrationError({
    message: ensureTerminalPeriod(error.message),
  })

export const toProxyProviderError = (error: Pick<BackendError, "message">) =>
  new ProxyProviderError({
    message: ensureTerminalPeriod(error.message),
  })

export class CredentialVaultError extends Schema.TaggedError<CredentialVaultError>()(
  "CredentialVaultError",
  {
    message: Schema.String,
    cause: Schema.optional(Schema.Unknown),
  }
) {}

const publicError = <Tag extends string>(tag: Tag) =>
  Schema.Struct({ _tag: Schema.Literal(tag), message: Schema.String })

export const BackendApiError = publicError("BackendError").pipe(
  HttpApiSchema.status(503)
)
export const PluginDomainNotFoundApiError = publicError(
  "PluginDomainNotFoundError"
).pipe(HttpApiSchema.status(404))
export const PluginServerUnavailableApiError = publicError(
  "PluginServerUnavailableError"
).pipe(HttpApiSchema.status(503))
export const PluginCredentialChangeSupersededApiError = publicError(
  "PluginCredentialChangeSupersededError"
).pipe(HttpApiSchema.status(409))
export const ExtractionApiError = publicError("ExtractionError").pipe(
  HttpApiSchema.status(422)
)
export const ValidationApiError = publicError("ValidationError").pipe(
  HttpApiSchema.status(400)
)
export const UsageLimitApiError = Schema.Struct({
  _tag: Schema.Literal("UsageLimitError"),
  message: Schema.String,
  retryAfterSeconds: Schema.Number,
}).pipe(HttpApiSchema.status(429))
export const UnauthorizedApiError = publicError("UnauthorizedError").pipe(
  HttpApiSchema.status(401)
)
export const NotFoundApiError = publicError("NotFoundError").pipe(
  HttpApiSchema.status(404)
)
export const CsrfApiError = publicError("CsrfError").pipe(
  HttpApiSchema.status(403)
)
export const PluginServerRegistrationApiError = publicError(
  "PluginServerRegistrationError"
).pipe(HttpApiSchema.status(422))
export const ProxyProviderApiError = publicError("ProxyProviderError").pipe(
  HttpApiSchema.status(422)
)
export const CredentialVaultApiError = publicError("CredentialVaultError").pipe(
  HttpApiSchema.status(503)
)
