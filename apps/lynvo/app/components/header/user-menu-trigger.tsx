import { UserIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { ComponentProps } from "react"

import { Button } from "~/components/ui/button"

interface UserIdentity {
  readonly name?: string | null
  readonly email: string
}

export interface UserMenuProps extends UserIdentity {
  readonly onRemotePlay: () => void
  readonly onLogout: () => void
}

export const UserMenuTrigger = ({
  name,
  email,
  ...props
}: UserIdentity & Omit<ComponentProps<typeof Button>, "name">) => (
  <Button
    {...props}
    type="button"
    variant="ghost"
    size="adaptive"
    aria-label={name || email || "Account"}
  >
    <HugeiconsIcon icon={UserIcon} className="size-4" strokeWidth={2} />
    <span className="hidden text-base font-normal sm:inline">
      {name || email}
    </span>
  </Button>
)
