import { useLinkFailure } from "~/features/links/link-failures"

interface ItemFailureNoteProps {
  readonly target: string
  readonly name?: string
}

export const ItemFailureNote = ({ target, name }: ItemFailureNoteProps) => {
  const failure = useLinkFailure(target)
  return failure ? (
    <p
      role="alert"
      className="border-b bg-destructive/15 px-4 py-4 text-sm text-pretty text-destructive"
    >
      {name ? `${name}: ${failure.message}` : failure.message}
    </p>
  ) : null
}
