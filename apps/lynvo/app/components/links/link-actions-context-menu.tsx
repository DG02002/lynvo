import {
  ArrowUpRight01Icon,
  Copy01Icon,
  Delete02Icon,
  MoreHorizontalIcon,
  Refresh01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useState } from "react"

import { RemoveLinkAlertDialog } from "~/components/links/remove-link-alert-dialog"
import { MenuTriggerButton } from "~/components/menu-trigger-button"
import { PlayerOption } from "~/components/player-option"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu"
import { PLAYER_DEFINITIONS, type PlayerDefinition } from "~/lib/player-utils"
import { showErrorToast, showLinkCopiedToast } from "~/lib/toast-notifications"

interface LinkActionsRemoveRequest {
  readonly url: string
  readonly id?: string
  readonly onRemove: () => void
}

interface LinkActionsDotMenuProps {
  itemLabel: string
  onCopyLink: () => void | Promise<void>
  resolveCopyLink?: () => Promise<string>
  onOpenInPlayer: (player: PlayerDefinition) => void
  onRefresh?: () => void
  isPlayable?: boolean
  removeRequest?: LinkActionsRemoveRequest
  removeLabel?: string
}

export function LinkActionsDotMenu({
  itemLabel,
  onCopyLink,
  resolveCopyLink,
  onOpenInPlayer,
  onRefresh,
  isPlayable = true,
  removeRequest,
  removeLabel = "Remove saved link",
}: LinkActionsDotMenuProps) {
  const [isRemoveDialogOpen, setIsRemoveDialogOpen] = useState(false)
  const handleCopy = async () => {
    try {
      if (resolveCopyLink) {
        const text = resolveCopyLink()
        if (globalThis.ClipboardItem && navigator.clipboard?.write) {
          // Start the clipboard write during the click, before a network wait
          // can expire the browser's activation for this clipboard command.
          await Promise.all([
            text,
            navigator.clipboard.write([
              new ClipboardItem({
                "text/plain": text.then(
                  (value) => new Blob([value], { type: "text/plain" })
                ),
              }),
            ]),
          ])
        } else {
          await navigator.clipboard.writeText(await text)
        }
      } else {
        await onCopyLink()
      }
      showLinkCopiedToast()
    } catch (error) {
      showErrorToast({
        title: "Couldn’t copy the link",
        description: error instanceof Error ? error.message : undefined,
      })
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <MenuTriggerButton
            type="button"
            look="media-row"
            onClick={(event) => event.stopPropagation()}
          >
            <HugeiconsIcon icon={MoreHorizontalIcon} />
            <span className="sr-only">Open menu for {itemLabel}</span>
          </MenuTriggerButton>
        }
      />
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onClick={() => void handleCopy()}>
          <HugeiconsIcon icon={Copy01Icon} />
          Copy link
        </DropdownMenuItem>
        {onRefresh && (
          <DropdownMenuItem onClick={onRefresh}>
            <HugeiconsIcon icon={Refresh01Icon} />
            Refresh
          </DropdownMenuItem>
        )}
        {isPlayable && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <HugeiconsIcon icon={ArrowUpRight01Icon} />
              Open in
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-56">
              {PLAYER_DEFINITIONS.map((player) => (
                <DropdownMenuItem
                  key={player.id}
                  onClick={() => onOpenInPlayer(player)}
                >
                  <PlayerOption player={player} />
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        {removeRequest && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setIsRemoveDialogOpen(true)}
            >
              <HugeiconsIcon icon={Delete02Icon} />
              {removeLabel}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
      {removeRequest && (
        <RemoveLinkAlertDialog
          item={removeRequest}
          open={isRemoveDialogOpen}
          onOpenChange={setIsRemoveDialogOpen}
          onRemove={removeRequest.onRemove}
        />
      )}
    </DropdownMenu>
  )
}
