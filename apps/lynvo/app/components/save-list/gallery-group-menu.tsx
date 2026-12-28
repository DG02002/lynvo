import { lazyRouteComponent } from "@tanstack/react-router"

import { LazyMenu } from "~/components/lazy-menu"

import { GalleryGroupMenuTrigger } from "./gallery-group-menu-trigger"
import type { GalleryGroupMenuProps } from "./gallery-group-menu-trigger"

const GalleryGroupDropdown = lazyRouteComponent(
  () => import("./gallery-group-dropdown")
)

export const GalleryGroupMenu = (props: GalleryGroupMenuProps) => {
  const { group, triggerLook, menu } = props
  return (
    <LazyMenu
      isOpen={menu?.isOpen}
      onOpen={() => menu?.setOpen(true)}
      part={GalleryGroupDropdown}
      renderTrigger={(triggerProps) => (
        <GalleryGroupMenuTrigger
          {...triggerProps}
          group={group}
          triggerLook={triggerLook}
        />
      )}
    >
      <GalleryGroupDropdown {...props} />
    </LazyMenu>
  )
}
