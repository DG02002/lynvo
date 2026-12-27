import {
  Copy01Icon,
  Delete02Icon,
  Refresh01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useState } from "react"

import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"
import { useCopyLink } from "~/components/links/use-copy-link"
import { RowMenuTrigger } from "~/components/menu-trigger-button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu"

import type { ResolvableLinkMenuProps } from "./resolvable-link-menu"

const ResolvableLinkDropdown = ({
  itemLabel,
  onCopyLink,
  onRefresh,
  onRemove,
}: ResolvableLinkMenuProps) => {
  const [isRemoveDialogOpen, setIsRemoveDialogOpen] = useState(false)
  const handleCopy = useCopyLink(onCopyLink)

  return (
    <>
      <DropdownMenu defaultOpen>
        <DropdownMenuTrigger
          render={<RowMenuTrigger itemLabel={itemLabel} />}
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

export default ResolvableLinkDropdown
