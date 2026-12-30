import type { Menu } from "@base-ui/react/menu"
import { Delete02Icon, Refresh01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRef, useState } from "react"

import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"
import { CopyLinksMenu } from "~/components/links/copy-links-menu"
import { OpenInMenu } from "~/components/links/open-in-menu"
import { RowMenuTrigger } from "~/components/menu-trigger-button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu"
import { getCopyableLinks } from "~/features/links/copyable-links"
import {
  getMenuPlacement,
  getMenuRootProps,
  keepFocusOnTrigger,
} from "~/hooks/use-card-menu-gesture"
import { useIsTvBroAndroidTv } from "~/lib/use-client-profile"

import { PlayFromMenu } from "./play-from-menu"
import type { ResolvableLinkMenuProps } from "./resolvable-link-menu"
import { SelectMenuItem } from "./select-menu-item"

const ResolvableLinkDropdown = ({
  itemLabel,
  menu,
  link,
  sourceUrl,
  servers,
  serverFailures,
  onOpenServer,
  onOpenInPlayer,
  onRefresh,
  onRemove,
}: ResolvableLinkMenuProps) => {
  const [isRemoveDialogOpen, setIsRemoveDialogOpen] = useState(false)
  const isTv = useIsTvBroAndroidTv()
  const menuRef = useRef<Menu.Root.Actions>(null)

  return (
    <>
      <DropdownMenu {...getMenuRootProps(menu)} actionsRef={menuRef}>
        <DropdownMenuTrigger
          ref={keepFocusOnTrigger}
          render={<RowMenuTrigger itemLabel={itemLabel} />}
        />
        <DropdownMenuContent {...getMenuPlacement(menu)} className="w-48">
          <DropdownMenuGroup>
            {!isTv && (
              <CopyLinksMenu
                links={getCopyableLinks({ sourceUrl, link, servers })}
                serverFailures={serverFailures}
                menuRef={menuRef}
              />
            )}
            <PlayFromMenu
              servers={servers}
              serverFailures={serverFailures}
              onOpenServer={onOpenServer}
            />
            <OpenInMenu onOpenInPlayer={onOpenInPlayer} />
            <DropdownMenuItem onClick={onRefresh}>
              <HugeiconsIcon icon={Refresh01Icon} />
              Refresh
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <SelectMenuItem />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setIsRemoveDialogOpen(true)}
            >
              <HugeiconsIcon icon={Delete02Icon} />
              Remove
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmationAlertDialog
        open={isRemoveDialogOpen}
        onOpenChange={setIsRemoveDialogOpen}
        title="Remove this link?"
        description="This removes the link from the playable choices."
        confirmLabel="Remove"
        confirmVariant="destructive"
        onConfirm={() => {
          onRemove()
          setIsRemoveDialogOpen(false)
        }}
      />
    </>
  )
}

export default ResolvableLinkDropdown
