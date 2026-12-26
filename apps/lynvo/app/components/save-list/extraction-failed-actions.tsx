import {
  Bug01Icon,
  Delete02Icon,
  Refresh01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { openLinkDialog } from "~/components/links/link-dialogs"
import { Button } from "~/components/ui/button"
import { linkCopy } from "~/features/links/link-copy"
import type { LinkViewItem } from "~/features/links/types"
import { cn } from "~/lib/utils"

interface ExtractionFailedActionsProps {
  readonly item: LinkViewItem
  readonly onDelete: () => void
  readonly onRetry?: () => void
  readonly isRetrying?: boolean
  readonly className?: string
}

export const ExtractionFailedActions = ({
  item,
  onDelete,
  onRetry,
  isRetrying = false,
  className,
}: ExtractionFailedActionsProps) => (
  <span
    className={cn("relative z-10 [&_button]:pointer-events-auto", className)}
  >
    <span className="flex flex-wrap items-center gap-2">
      {onRetry && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isRetrying}
          aria-busy={isRetrying}
          onClick={onRetry}
        >
          <HugeiconsIcon
            icon={Refresh01Icon}
            className={
              isRetrying ? "animate-spin motion-reduce:animate-none" : undefined
            }
          />
          Retry
        </Button>
      )}
      <Button type="button" variant="outline" size="sm" onClick={onDelete}>
        <HugeiconsIcon icon={Delete02Icon} />
        Delete
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => openLinkDialog({ kind: "report", item })}
      >
        <HugeiconsIcon icon={Bug01Icon} />
        {linkCopy.actions.reportIssue}
      </Button>
    </span>
  </span>
)
