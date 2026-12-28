import { sessionExpiredCopy } from "~/lib/session-copy"

export interface ExtractionCommandFailure {
  readonly kind:
    | "session-expired"
    | "transient"
    | "rate-limited"
    | "plugin-server-down"
}

export class ExtractionCommandError extends Error {
  readonly _tag = "ExtractionCommandError"
  readonly failure: ExtractionCommandFailure

  constructor({ failure }: { readonly failure: ExtractionCommandFailure }) {
    super(failure.kind)
    this.name = this._tag
    this.failure = failure
  }
}

export const presentExtractionFailure = (
  failure: ExtractionCommandFailure
): string => {
  switch (failure.kind) {
    case "session-expired":
      return sessionExpiredCopy.retry
    case "transient":
      return "Extraction is temporarily unavailable. Try again in a moment."
    case "rate-limited":
      return "Extraction is rate-limited. Wait a moment, then try again."
    case "plugin-server-down":
      return "The Plugin Server is unavailable. Try again later or choose another Plugin Server."
    default:
      throw new Error("Unexpected extraction failure")
  }
}
