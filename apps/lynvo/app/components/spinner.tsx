import { Loading03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { ComponentProps } from "react"

import { cn } from "~/lib/utils"

export const Spinner = ({
  className,
  ...props
}: Omit<ComponentProps<typeof HugeiconsIcon>, "icon" | "ref">) => (
  <HugeiconsIcon
    icon={Loading03Icon}
    data-slot="spinner"
    role="status"
    aria-label="Loading"
    className={cn("size-4 animate-spin", className)}
    {...props}
  />
)
