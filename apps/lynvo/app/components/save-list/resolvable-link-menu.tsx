import {
  Copy01Icon,
  Delete02Icon,
  MoreHorizontalIcon,
  Refresh01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRef, useState } from "react"

import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"
import { MenuTriggerButton } from "~/components/menu-trigger-button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu"
import { notifyClipboardWrite } from "~/lib/clipboard-events"
import { showErrorToast, showLinkCopiedToast } from "~/lib/toast-notifications"

interface ResolvableLinkMenuProps {
  itemLabel: string
  onCopyLink: () => void | Promise<void>
  onRefresh: () => void
  onRemove: () => void
}

export const ResolvableLinkMenu = ({
  itemLabel,
  onCopyLink,
  onRefresh,
  onRemove,
}: ResolvableLinkMenuProps) => {
  const [isRemoveDialogOpen, setIsRemoveDialogOpen] = useState(false)
  const copyInFlight = useRef(false)

  const handleCopy = async () => {
    if (copyInFlight.current) {
      return
    }
    copyInFlight.current = true
    try {
      await onCopyLink()
      notifyClipboardWrite()
      showLinkCopiedToast()
    } catch (error) {
      showErrorToast({
        title: "Couldn’t copy the link",
        description: error instanceof Error ? error.message : undefined,
      })
    } finally {
      copyInFlight.current = false
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <MenuTriggerButton look="media-row">
              <HugeiconsIcon icon={MoreHorizontalIcon} />
              <span className="sr-only">Open menu for {itemLabel}</span>
            </MenuTriggerButton>
          }
        />
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => void handleCopy()}>
              <HugeiconsIcon icon={Copy01Icon} />
              Copy link
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onRefresh}>
              <HugeiconsIcon icon={Refresh01Icon} />
              Refresh
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setIsRemoveDialogOpen(true)}
            >
              <HugeiconsIcon icon={Delete02Icon} />
              Remove link
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmationAlertDialog
        open={isRemoveDialogOpen}
        onOpenChange={setIsRemoveDialogOpen}
        title="Remove this link?"
        description="This removes the link from the playable choices."
        confirmLabel="Remove link"
        confirmVariant="destructive"
        onConfirm={() => {
          onRemove()
          setIsRemoveDialogOpen(false)
        }}
      />
    </>
  )
}
