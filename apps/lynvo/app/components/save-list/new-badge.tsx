import { Badge } from "~/components/ui/badge"

interface NewBadgeProps {
  readonly placement: "details" | "row-end"
}

export const NewBadge = ({ placement }: NewBadgeProps) =>
  placement === "details" ? (
    <Badge
      variant="success"
      size="sm"
      className="ms-auto md:hidden"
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
