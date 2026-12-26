import { lazy } from "react"

import { LazyMenu } from "~/components/lazy-menu"

import { GalleryGroupMenuTrigger } from "./gallery-group-menu-trigger"
import type { GalleryGroupMenuProps } from "./gallery-group-menu-trigger"

const loadDropdown = () => import("./gallery-group-dropdown")
const GalleryGroupDropdown = lazy(loadDropdown)

export const GalleryGroupMenu = (props: GalleryGroupMenuProps) => {
  const { group, triggerLook, menuOpen, onMenuOpenChange } = props
  return (
    <LazyMenu
      isOpen={menuOpen}
      onOpen={() => onMenuOpenChange?.(true)}
      preload={loadDropdown}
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
