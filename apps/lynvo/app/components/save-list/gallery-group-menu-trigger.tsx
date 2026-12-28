import { MoreHorizontalIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { MediaArtworkIdentity } from "@lynvo/lynvo-plugin-server/artwork-contracts"
import type { ComponentProps } from "react"

import { MenuTriggerButton } from "~/components/menu-trigger-button"
import type { MenuTriggerLook } from "~/components/menu-trigger-button"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import type { GalleryGroup } from "~/features/links/media-artwork"

import type { EpisodeNamesOption } from "./episode-names-menu-item"

export interface GalleryGroupMenuProps {
  readonly group: GalleryGroup
  readonly actions: LinkItemActions
  readonly onExit?: () => void
  readonly triggerLook: MenuTriggerLook
  readonly menuOpen?: boolean
  readonly onMenuOpenChange?: (open: boolean) => void
  readonly onMenuOpenChangeComplete?: (open: boolean) => void
  readonly menuAlign?: "start" | "end"
  readonly episodeNames?: EpisodeNamesOption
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
