import { AiImageEditIcon, Delete02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useState } from "react"

import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"
import { openLinkDialog } from "~/components/links/link-dialogs"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu"
import { linkCopy } from "~/features/links/link-copy"
import { useCanChangeArtwork } from "~/features/links/media-artwork"
import {
  getMenuPlacement,
  getMenuRootProps,
  keepFocusOnTrigger,
} from "~/hooks/use-card-menu-gesture"
import { formatItemCount } from "~/lib/format-item-count"
import { useIsTvBroAndroidTv } from "~/lib/use-client-profile"

import { FolderMenuItems } from "./folder-menu-items"
import {
  createGalleryGroupArtworkSetter,
  GalleryGroupMenuTrigger,
} from "./gallery-group-menu-trigger"
import type { GalleryGroupMenuProps } from "./gallery-group-menu-trigger"
import { getGroupSavedArtwork } from "./group-preload"
import { SelectMenuItem } from "./select-menu-item"

const GalleryGroupDropdown = ({
  group,
  actions,
  onExit,
  triggerLook,
  menu,
  folderOptions,
}: GalleryGroupMenuProps) => {
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const isTv = useIsTvBroAndroidTv()
  const { setArtwork } = actions
  const canChangeArtwork = useCanChangeArtwork(
    group.artworkRequest,
    getGroupSavedArtwork(group)
  )
  const itemCountLabel = formatItemCount(group.items.length)

  const removeAllItems = () => {
    void actions.removeMany(
      group.items.map((item) => ({ url: item.url, id: item.id }))
    )
    onExit?.()
  }

  return (
    <>
      <DropdownMenu {...getMenuRootProps(menu)}>
        <DropdownMenuTrigger
          ref={keepFocusOnTrigger}
          render={
            <GalleryGroupMenuTrigger group={group} triggerLook={triggerLook} />
          }
        />
        <DropdownMenuContent
          {...getMenuPlacement(menu)}
          className={folderOptions ? "w-60" : "w-48"}
        >
          {folderOptions && <FolderMenuItems {...folderOptions} />}
          {!isTv && setArtwork && canChangeArtwork && (
            <>
              <DropdownMenuGroup>
                <DropdownMenuItem
                  onClick={() =>
                    openLinkDialog({
                      kind: "artwork",
                      item: group.items[0],
                      setArtwork: createGalleryGroupArtworkSetter(
                        group,
                        setArtwork
                      ),
                    })
                  }
                >
                  <HugeiconsIcon icon={AiImageEditIcon} />
                  {linkCopy.actions.changeArtwork}
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuGroup>
            <SelectMenuItem />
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

export default GalleryGroupDropdown
