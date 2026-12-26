import { lazy } from "react"

import { LazyMenu } from "~/components/lazy-menu"

import { UserMenuTrigger } from "./user-menu-trigger"
import type { UserMenuProps } from "./user-menu-trigger"

const loadDropdown = () => import("./user-dropdown")
const UserDropdown = lazy(loadDropdown)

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
