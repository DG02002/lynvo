import { UserIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { lazy } from "react"
import type { ComponentProps } from "react"

import { LazyMenu } from "~/components/lazy-menu"
import { Button } from "~/components/ui/button"

const loadDropdown = () => import("./user-dropdown")
const UserDropdown = lazy(loadDropdown)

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

export const UserMenu = (props: UserMenuProps) => (
  <LazyMenu
    preload={loadDropdown}
    renderTrigger={(triggerProps) => (
      <UserMenuTrigger
        {...triggerProps}
        name={props.name}
        email={props.email}
      />
    )}
  >
    <UserDropdown {...props} />
  </LazyMenu>
)
