import {
  ArrowUpRight01Icon,
  Copy01Icon,
  Delete02Icon,
  Refresh01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRef } from "react"

import { openLinkDialog } from "~/components/links/link-dialogs"
import { RowMenuTrigger } from "~/components/menu-trigger-button"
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
import { showErrorToast, showLinkCopiedToast } from "~/lib/toast-notifications"

import type { LinkActionsDotMenuProps } from "./link-actions-dot-menu"

const copyResolvedLink = async (text: Promise<string>) => {
  if (!globalThis.ClipboardItem || !navigator.clipboard?.write) {
    await navigator.clipboard.writeText(await text)
    return
  }

  const clipboardData = text.then(
    (value) => new Blob([value], { type: "text/plain" })
  )
  void clipboardData.catch(() => undefined)

  try {
    const clipboardItem = new ClipboardItem({ "text/plain": clipboardData })
    await Promise.all([text, navigator.clipboard.write([clipboardItem])])
    return
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error
    }
  }

  await navigator.clipboard.writeText(await text)
}

const LinkActionsDropdown = ({
  itemLabel,
  onCopyLink,
  resolveCopyLink,
  onOpenInPlayer,
  onRefresh,
  isPlayable = true,
  removeRequest,
  removeLabel = "Remove saved link",
}: LinkActionsDotMenuProps) => {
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
    <DropdownMenu defaultOpen>
      <DropdownMenuTrigger
        render={
          <RowMenuTrigger
            itemLabel={itemLabel}
            onClick={(event) => event.stopPropagation()}
          />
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
              onClick={() =>
                openLinkDialog({
                  kind: "remove",
                  target: removeRequest,
                  onRemove: removeRequest.onRemove,
                })
              }
            >
              <HugeiconsIcon icon={Delete02Icon} />
              {removeLabel}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default LinkActionsDropdown
