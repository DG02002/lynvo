import type { Menu } from "@base-ui/react/menu"
import {
  ArrowUpRight01Icon,
  Delete02Icon,
  Refresh01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRef } from "react"

import { openLinkDialog } from "~/components/links/link-dialogs"
import { RowMenuTrigger } from "~/components/menu-trigger-button"
import { PlayerOption } from "~/components/player-option"
import { SelectMenuItem } from "~/components/save-list/select-menu-item"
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
import {
  getMenuPlacement,
  getMenuRootProps,
  keepFocusOnTrigger,
} from "~/hooks/use-card-menu-gesture"
import { notifyClipboardWrite } from "~/lib/clipboard-events"
import { copyText } from "~/lib/copy-text"
import { PLAYER_DEFINITIONS } from "~/lib/player-utils"
import { useIsTvBroAndroidTv } from "~/lib/use-client-profile"

import { CopyMenuItem } from "./copy-menu-item"
import type { LinkActionsDotMenuProps } from "./link-actions-dot-menu"

const copyResolvedLink = async (text: Promise<string>): Promise<void> => {
  if (!globalThis.ClipboardItem || !navigator.clipboard?.write) {
    await copyText(await text)
    return
  }

  const clipboardData = text.then(
    (value) => new Blob([value], { type: "text/plain" })
  )
  void clipboardData.catch(() => undefined)

  try {
    const clipboardItem = new ClipboardItem({ "text/plain": clipboardData })
    await Promise.all([text, navigator.clipboard.write([clipboardItem])])
    notifyClipboardWrite()
    return
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error
    }
  }

  await copyText(await text)
}

const LinkActionsDropdown = ({
  itemLabel,
  menu,
  onCopyLink,
  resolveCopyLink,
  onOpenInPlayer,
  onRefresh,
  isPlayable = true,
  removeRequest,
}: LinkActionsDotMenuProps) => {
  const menuRef = useRef<Menu.Root.Actions>(null)
  const copyLink = resolveCopyLink
    ? () => copyResolvedLink(resolveCopyLink())
    : onCopyLink
  const showCopy = !useIsTvBroAndroidTv() && copyLink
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
        {showCopy && (
          <CopyMenuItem label="Copy link" copy={copyLink} menuRef={menuRef} />
        )}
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
              {removeRequest.label}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default LinkActionsDropdown
