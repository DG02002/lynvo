import { lazyRouteComponent } from "@tanstack/react-router"

import { LazyMenu } from "~/components/lazy-menu"

import { LinkItemMenuTrigger } from "./link-item-menu-trigger"
import type { LinkItemMenuProps } from "./link-item-menu-trigger"

const LinkItemDropdown = lazyRouteComponent(
  () => import("./link-item-dropdown")
)

export const LinkItemMenu = (props: LinkItemMenuProps) => {
  const { item, isRefreshing, triggerLook, menuOpen, onMenuOpenChange } = props
  return (
    <LazyMenu
      isOpen={menuOpen}
      onOpen={() => onMenuOpenChange?.(true)}
      part={LinkItemDropdown}
      renderTrigger={(triggerProps) => (
        <LinkItemMenuTrigger
          {...triggerProps}
          item={item}
          isRefreshing={isRefreshing}
          triggerLook={triggerLook}
        />
      )}
    >
      <LinkItemDropdown {...props} defaultOpen={menuOpen === undefined} />
    </LazyMenu>
  )
}
