import { Refresh01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "~/components/ui/button"
import { cn } from "~/lib/utils"

interface ExtractionFailureProps {
  readonly message: string
  readonly onRetry?: () => void
  readonly className?: string
}

export const ExtractionFailure = ({
  message,
  onRetry,
  className,
}: ExtractionFailureProps) => (
  <span
    className={cn(
      "relative z-10 flex flex-wrap items-center gap-x-4 gap-y-2",
      className
    )}
  >
    <span
      role="alert"
      className="text-xs text-pretty whitespace-pre-line text-destructive"
    >
      {message}
    </span>
    {onRetry && (
      <Button
        data-nav-skip
        type="button"
        variant="outline"
        size="sm"
        className="pointer-events-auto"
        onClick={onRetry}
      >
        <HugeiconsIcon icon={Refresh01Icon} />
        Retry
      </Button>
    )}
  </span>
)
