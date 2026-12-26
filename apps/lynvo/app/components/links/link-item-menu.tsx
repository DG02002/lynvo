import { lazy } from "react"

import { LazyMenu } from "~/components/lazy-menu"

import { LinkItemMenuTrigger } from "./link-item-menu-trigger"
import type { LinkItemMenuProps } from "./link-item-menu-trigger"

const loadDropdown = () => import("./link-item-dropdown")
const LinkItemDropdown = lazy(loadDropdown)

export const LinkItemMenu = (props: LinkItemMenuProps) => {
  const { item, isRefreshing, triggerLook, menuOpen, onMenuOpenChange } = props
  return (
    <LazyMenu
      isOpen={menuOpen}
      onOpen={() => onMenuOpenChange?.(true)}
      preload={loadDropdown}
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
