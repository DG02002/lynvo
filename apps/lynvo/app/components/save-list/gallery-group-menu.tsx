import {
  AiImageEditIcon,
  Delete02Icon,
  MoreHorizontalIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useState } from "react"
import type { MediaArtworkIdentity } from "~shared/api-contracts"

import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"
import { ChangeArtworkDialog } from "~/components/links/change-artwork-dialog"
import { MenuTriggerButton } from "~/components/menu-trigger-button"
import type { MenuTriggerLook } from "~/components/menu-trigger-button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu"
import { linkCopy } from "~/features/links/link-copy"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import type { GalleryGroup } from "~/features/links/media-artwork"
import { formatItemCount } from "~/lib/format-item-count"

interface GalleryGroupMenuProps {
  readonly group: GalleryGroup
  readonly actions: LinkItemActions
  readonly onExit?: () => void
  readonly triggerLook: MenuTriggerLook
  readonly menuOpen?: boolean
  readonly onMenuOpenChange?: (open: boolean) => void
  readonly onMenuOpenChangeComplete?: (open: boolean) => void
  /** "start" when the trigger sits at a pointer, so the menu opens beside it. */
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

export const GalleryGroupMenu = ({
  group,
  actions,
  onExit,
  triggerLook,
  menuOpen,
  onMenuOpenChange,
  onMenuOpenChangeComplete,
  menuAlign = "end",
}: GalleryGroupMenuProps) => {
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isArtworkDialogOpen, setIsArtworkDialogOpen] = useState(false)
  const { setArtwork } = actions
  const itemCountLabel = formatItemCount(group.items.length)

  const removeAllItems = () => {
    void actions.removeMany(
      group.items.map((item) => ({ url: item.url, id: item.id }))
    )
    onExit?.()
  }

  return (
    <>
      <DropdownMenu
        open={menuOpen}
        onOpenChange={onMenuOpenChange}
        onOpenChangeComplete={onMenuOpenChangeComplete}
      >
        <DropdownMenuTrigger
          render={
            <MenuTriggerButton
              look={triggerLook}
              aria-label={`Open menu for ${group.displayTitle}`}
            >
              <HugeiconsIcon icon={MoreHorizontalIcon} />
              <span className="sr-only">
                Open menu for {group.displayTitle}
              </span>
            </MenuTriggerButton>
          }
        />
        <DropdownMenuContent align={menuAlign} className="w-48">
          {setArtwork && (
            <>
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={() => setIsArtworkDialogOpen(true)}>
                  <HugeiconsIcon icon={AiImageEditIcon} />
                  {linkCopy.actions.changeArtwork}
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuGroup>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setIsDeleteDialogOpen(true)}
            >
              <HugeiconsIcon icon={Delete02Icon} />
              Delete all
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {/* The group shows the first stored pick, so a new pick is written to
          every member to keep them from disagreeing. */}
      <ChangeArtworkDialog
        item={group.items[0]}
        open={isArtworkDialogOpen}
        onOpenChange={setIsArtworkDialogOpen}
        setArtwork={createGalleryGroupArtworkSetter(group, setArtwork)}
      />
      <ConfirmationAlertDialog
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
        title={`Remove ${itemCountLabel} from your library?`}
        description={`This removes every saved link grouped under ${group.displayTitle}. You can save them again from their source links.`}
        confirmLabel="Delete all"
        confirmVariant="destructive"
        onConfirm={() => {
          removeAllItems()
          setIsDeleteDialogOpen(false)
        }}
      />
    </>
  )
}
