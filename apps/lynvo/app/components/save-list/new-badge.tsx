import { Badge } from "~/components/ui/badge"
import { cn } from "~/lib/utils"

interface NewBadgeProps {
  readonly placement: "details" | "row-end"
  readonly isSmallScreenOnly?: boolean
}

export const NewBadge = ({
  placement,
  isSmallScreenOnly = placement === "details",
}: NewBadgeProps) =>
  isSmallScreenOnly ? (
    <Badge
      variant="success"
      size="sm"
      className={cn(
        "md:hidden",
        placement === "details" ? "ms-auto" : "ms-3 self-center"
      )}
      aria-hidden="true"
    >
      New
    </Badge>
  ) : (
    <Badge
      variant="success"
      className="ms-3 hidden self-center md:inline-flex"
      aria-hidden="true"
    >
      New
    </Badge>
  )
