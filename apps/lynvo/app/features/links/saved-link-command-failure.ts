import type { ExtractionCommandFailure } from "~/lib/extraction/errors"

export type SavedLinkCommandFailure =
  | {
      readonly kind: "storage-limit"
      readonly usedBytes: number
      readonly limitBytes: number
    }
  | {
      readonly kind: "link-too-large"
      readonly sizeBytes: number
      readonly limitBytes: number
    }
  | { readonly kind: "session-changed" }
  | { readonly kind: "validation"; readonly message: string }
  | { readonly kind: "temporarily-unavailable"; readonly reference: string }
  | ExtractionCommandFailure

export class SavedLinkCommandError extends Error {
  readonly _tag = "SavedLinkCommandError"
  readonly failure: SavedLinkCommandFailure

  constructor({ failure }: { readonly failure: SavedLinkCommandFailure }) {
    super(failure.kind)
    this.name = this._tag
    this.failure = failure
  }
}
