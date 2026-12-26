import { MoreHorizontalIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { lazy } from "react"
import type { ComponentProps } from "react"
import type { MediaArtworkIdentity } from "~shared/api-contracts"

import { LazyMenu } from "~/components/lazy-menu"
import { MenuTriggerButton } from "~/components/menu-trigger-button"
import type { MenuTriggerLook } from "~/components/menu-trigger-button"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import type { GalleryGroup } from "~/features/links/media-artwork"

const loadDropdown = () => import("./gallery-group-dropdown")
const GalleryGroupDropdown = lazy(loadDropdown)

export interface GalleryGroupMenuProps {
  readonly group: GalleryGroup
  readonly actions: LinkItemActions
  readonly onExit?: () => void
  readonly triggerLook: MenuTriggerLook
  readonly menuOpen?: boolean
  readonly onMenuOpenChange?: (open: boolean) => void
  readonly onMenuOpenChangeComplete?: (open: boolean) => void
  readonly menuAlign?: "start" | "end"
}

export const createGalleryGroupArtworkSetter = (
  group: GalleryGroup,
  setArtwork: LinkItemActions["setArtwork"]
): LinkItemActions["setArtwork"] => {
  if (!setArtwork) {
    return undefined
  }
  return (_itemUrl: string, identity: MediaArtworkIdentity) => {
    for (const item of group.items) {
      setArtwork(item.url, identity)
    }
  }
}

type GalleryGroupMenuTriggerProps = Pick<
  GalleryGroupMenuProps,
  "group" | "triggerLook"
> &
  Omit<ComponentProps<typeof MenuTriggerButton>, "look">

export const GalleryGroupMenuTrigger = ({
  group,
  triggerLook,
  ...props
}: GalleryGroupMenuTriggerProps) => (
  <MenuTriggerButton
    {...props}
    look={triggerLook}
    aria-label={`Open menu for ${group.displayTitle}`}
  >
    <HugeiconsIcon icon={MoreHorizontalIcon} />
  </MenuTriggerButton>
)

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
