import {
  ArrowUpRight01Icon,
  Copy01Icon,
  Delete02Icon,
  MoreHorizontalIcon,
  Refresh01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRef, useState } from "react"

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
import { notifyClipboardWrite } from "~/lib/clipboard-events"
import { PLAYER_DEFINITIONS } from "~/lib/player-utils"
import type { PlayerDefinition } from "~/lib/player-utils"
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

const copyResolvedLink = async (text: Promise<string>) => {
  if (!globalThis.ClipboardItem || !navigator.clipboard?.write) {
    await navigator.clipboard.writeText(await text)
    return
  }

  const clipboardData = text.then(
    (value) => new Blob([value], { type: "text/plain" })
  )
  // The browser may reject the ClipboardItem payload before it consumes it.
  // Keep a handler attached while text resolution continues for the fallback.
  void clipboardData.catch(() => undefined)

  try {
    const clipboardItem = new ClipboardItem({ "text/plain": clipboardData })
    // Start the clipboard write during the click, before a network wait can
    // expire the browser's activation for this clipboard command.
    await Promise.all([text, navigator.clipboard.write([clipboardItem])])
    return
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error
    }
  }

  await navigator.clipboard.writeText(await text)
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
  const copyInFlight = useRef(false)
  const handleCopy = async () => {
    if (copyInFlight.current) {
      return
    }
    copyInFlight.current = true
    try {
      if (resolveCopyLink) {
        await copyResolvedLink(resolveCopyLink())
      } else {
        await onCopyLink()
      }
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
