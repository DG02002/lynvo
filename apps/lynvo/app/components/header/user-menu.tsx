import { lazyRouteComponent } from "@tanstack/react-router"

import { LazyMenu } from "~/components/lazy-menu"

import { UserMenuTrigger } from "./user-menu-trigger"
import type { UserMenuProps } from "./user-menu-trigger"

const UserDropdown = lazyRouteComponent(() => import("./user-dropdown"))

export const UserMenu = (props: UserMenuProps) => (
  <LazyMenu
    part={UserDropdown}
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
