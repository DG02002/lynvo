import type { ContentfulStatusCode } from "hono/utils/http-status"

import type { SavedLinkCommandFailure } from "~/features/links/saved-link-command-failure"

import { LINK_LIMIT_BYTES } from "../shared/constants"
import type { LibraryLimitError } from "./library-storage"
import { isLibraryLimitError, isLinkTooLargeError } from "./library-storage"

type FailureTag =
  | "BackendError"
  | "CredentialVaultError"
  | "ExtractionError"
  | "ForbiddenError"
  | "NotFoundError"
  | "PluginServerRegistrationError"
  | "ProxyProviderError"
  | "UnauthorizedError"
  | "UsageLimitError"
  | "ValidationError"

const STATUS_BY_TAG = {
  BackendError: 503,
  CredentialVaultError: 503,
  ExtractionError: 422,
  ForbiddenError: 403,
  NotFoundError: 404,
  PluginServerRegistrationError: 422,
  ProxyProviderError: 422,
  UnauthorizedError: 401,
  UsageLimitError: 429,
  ValidationError: 400,
} as const satisfies Record<FailureTag, ContentfulStatusCode>

export class RequestError extends Error {
  readonly status: ContentfulStatusCode
  readonly body: object
  readonly retryAfterSeconds?: number

  constructor(details: {
    readonly status: ContentfulStatusCode
    readonly message: string
    readonly body: object
    readonly retryAfterSeconds?: number
  }) {
    super(details.message)
    this.name = "RequestError"
    this.status = details.status
    this.body = details.body
    this.retryAfterSeconds = details.retryAfterSeconds
  }
}

export const isRequestError = (error: unknown): error is RequestError =>
  error instanceof RequestError

export const failure = (
  tag: FailureTag,
  message: string,
  retryAfterSeconds?: number
): RequestError =>
  new RequestError({
    status: STATUS_BY_TAG[tag],
    message,
    body: { _tag: tag, message, retryAfterSeconds },
    retryAfterSeconds,
  })

export const linkFailure = (
  status: ContentfulStatusCode,
  message: string
): RequestError =>
  new RequestError({
    status,
    message,
    body: {
      failure: {
        kind: "validation",
        message,
      } satisfies SavedLinkCommandFailure,
    },
  })

export const LINK_MISSING_MESSAGE = "Link not found or no longer available"

const limitFailure = (error: LibraryLimitError): RequestError =>
  error.kind === "links"
    ? linkFailure(
        422,
        `Your library holds ${error.limit} links. Remove some links and try again.`
      )
    : new RequestError({
        status: 422,
        message: error.message,
        body: {
          failure: {
            kind: "storage-limit",
            usedBytes: error.used,
            limitBytes: error.limit,
          } satisfies SavedLinkCommandFailure,
        },
      })

const toRequestError = (error: unknown): RequestError => {
  if (isRequestError(error)) {
    return error
  }
  if (isLibraryLimitError(error)) {
    return limitFailure(error)
  }
  if (isLinkTooLargeError(error)) {
    return new RequestError({
      status: 422,
      message: error.message,
      body: {
        failure: {
          kind: "link-too-large",
          sizeBytes: error.sizeBytes,
          limitBytes: LINK_LIMIT_BYTES,
        } satisfies SavedLinkCommandFailure,
      },
    })
  }
  return failure(
    "BackendError",
    "Lynvo is temporarily unavailable. Try again shortly."
  )
}

export const failureResponse = (error: unknown): Response => {
  const known = toRequestError(error)
  return Response.json(known.body, {
    status: known.status,
    headers:
      known.retryAfterSeconds === undefined
        ? undefined
        : { "Retry-After": String(known.retryAfterSeconds) },
  })
}
