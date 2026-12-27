import { lazyRouteComponent } from "@tanstack/react-router"

import { LazyMenu } from "~/components/lazy-menu"

import { GalleryGroupMenuTrigger } from "./gallery-group-menu-trigger"
import type { GalleryGroupMenuProps } from "./gallery-group-menu-trigger"

const GalleryGroupDropdown = lazyRouteComponent(
  () => import("./gallery-group-dropdown")
)

export const GalleryGroupMenu = (props: GalleryGroupMenuProps) => {
  const { group, triggerLook, menuOpen, onMenuOpenChange } = props
  return (
    <LazyMenu
      isOpen={menuOpen}
      onOpen={() => onMenuOpenChange?.(true)}
      part={GalleryGroupDropdown}
      renderTrigger={(triggerProps) => (
        <GalleryGroupMenuTrigger
          {...triggerProps}
          group={group}
          triggerLook={triggerLook}
        />
      )}
    >
      <GalleryGroupDropdown {...props} defaultOpen={menuOpen === undefined} />
    </LazyMenu>
  )
}
