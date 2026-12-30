import type { ServerFailure } from "~/features/links/link-failures"

interface ServerMenuLabelProps {
  readonly name: string
  readonly target: string
  readonly failures?: ReadonlyArray<ServerFailure>
}

export const ServerMenuLabel = ({
  name,
  target,
  failures,
}: ServerMenuLabelProps) => {
  const reason = failures?.find((failure) => failure.target === target)?.reason
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate">{name}</span>
      {reason && (
        <span className="text-xs text-destructive first-letter:uppercase">
          {reason}
        </span>
      )}
    </span>
  )
}
