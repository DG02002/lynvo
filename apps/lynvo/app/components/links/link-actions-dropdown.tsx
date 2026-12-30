import type { Menu } from "@base-ui/react/menu"
import { Delete02Icon, Refresh01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRef } from "react"

import { openLinkDialog } from "~/components/links/link-dialogs"
import { RowMenuTrigger } from "~/components/menu-trigger-button"
import { SelectMenuItem } from "~/components/save-list/select-menu-item"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu"
import {
  getMenuPlacement,
  getMenuRootProps,
  keepFocusOnTrigger,
} from "~/hooks/use-card-menu-gesture"
import { useIsTvBroAndroidTv } from "~/lib/use-client-profile"

import { CopyLinksMenu } from "./copy-links-menu"
import type { LinkActionsDotMenuProps } from "./link-actions-dot-menu"
import { OpenInMenu } from "./open-in-menu"

const LinkActionsDropdown = ({
  itemLabel,
  menu,
  copyableLinks,
  onOpenInPlayer,
  onRefresh,
  isPlayable = true,
  removeRequest,
}: LinkActionsDotMenuProps) => {
  const menuRef = useRef<Menu.Root.Actions>(null)
  const showCopy = !useIsTvBroAndroidTv() && copyableLinks
  const hasLinkItems = Boolean(showCopy || onRefresh || isPlayable)

  return (
    <DropdownMenu {...getMenuRootProps(menu)} actionsRef={menuRef}>
      <DropdownMenuTrigger
        ref={keepFocusOnTrigger}
        render={
          <RowMenuTrigger
            itemLabel={itemLabel}
            onClick={(event) => event.stopPropagation()}
          />
        }
      />
      <DropdownMenuContent {...getMenuPlacement(menu)} className="w-56">
        {showCopy && <CopyLinksMenu links={copyableLinks} menuRef={menuRef} />}
        {onRefresh && (
          <DropdownMenuItem onClick={onRefresh}>
            <HugeiconsIcon icon={Refresh01Icon} />
            Refresh
          </DropdownMenuItem>
        )}
        {isPlayable && <OpenInMenu onOpenInPlayer={onOpenInPlayer} />}
        {removeRequest && (
          <>
            {hasLinkItems && <DropdownMenuSeparator />}
            <SelectMenuItem />
            <DropdownMenuItem
              variant="destructive"
              onClick={() =>
                openLinkDialog({
                  kind: "remove",
                  copy: removeRequest.copy,
                  onRemove: removeRequest.onRemove,
                })
              }
            >
              <HugeiconsIcon icon={Delete02Icon} />
              Remove
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default LinkActionsDropdown
