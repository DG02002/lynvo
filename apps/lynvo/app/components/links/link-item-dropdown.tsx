import {
  AiImageEditIcon,
  ArrowUpRight01Icon,
  Bug01Icon,
  Copy01Icon,
  Delete02Icon,
  Refresh01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PlayerOption } from "~/components/player-option"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu"
import { linkCopy } from "~/features/links/link-copy"
import { isDirectMediaItem } from "~/features/links/link-metadata-accessors"
import {
  getMediaNodeInteractionState,
  getMediaNodeTargetOrUndefined,
} from "~/features/links/media-node-interaction"
import { openInPlayerAndLogError } from "~/features/links/open-in-player"
import { useShouldAutoSaveAllLinks } from "~/features/site/settings/auto-save-links-preference"
import { notifyClipboardWrite } from "~/lib/clipboard-events"
import { openInSpecificPlayer, PLAYER_DEFINITIONS } from "~/lib/player-utils"
import { showErrorToast, showLinkCopiedToast } from "~/lib/toast-notifications"

import { openLinkDialog } from "./link-dialogs"
import { LinkItemMenuTrigger } from "./link-item-menu-trigger"
import type { LinkItemMenuProps } from "./link-item-menu-trigger"

interface LinkItemDropdownProps extends LinkItemMenuProps {
  readonly defaultOpen?: boolean
}

const LinkItemDropdown = ({
  item,
  actions,
  showRemove = false,
  onRemoved,
  playableLink,
  isRefreshing = false,
  triggerLook,
  menuOpen,
  defaultOpen,
  onMenuOpenChange,
  onMenuOpenChangeComplete,
  menuAlign = "end",
  showChangeArtwork = true,
}: LinkItemDropdownProps) => {
  const shouldAutoSaveAllLinks = useShouldAutoSaveAllLinks()
  const showRefreshAction = !isDirectMediaItem(item)
  const refreshActionLabel = shouldAutoSaveAllLinks
    ? "Refresh"
    : "Refresh link choices"
  const refreshLink = shouldAutoSaveAllLinks
    ? actions.softRefresh
    : actions.hardRefresh
  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(item.url)
      } else {
        const textArea = document.createElement("textarea")
        textArea.value = item.url
        textArea.style.cssText = "position:fixed;left:-9999px;top:0"
        document.body.appendChild(textArea)
        textArea.focus()
        textArea.select()
        document.execCommand("copy")
        document.body.removeChild(textArea)
      }
      notifyClipboardWrite()
      showLinkCopiedToast()
    } catch {
      showErrorToast({ title: "Unable to copy the link. Try again." })
    }
  }

  const removeItem = () => {
    actions.remove(item.url, item.id)
    onRemoved?.()
  }

  return (
    <DropdownMenu
      open={menuOpen}
      defaultOpen={defaultOpen}
      onOpenChange={onMenuOpenChange}
      onOpenChangeComplete={onMenuOpenChangeComplete}
    >
      <DropdownMenuTrigger
        render={
          <LinkItemMenuTrigger
            item={item}
            isRefreshing={isRefreshing}
            triggerLook={triggerLook}
          />
        }
      />
      <DropdownMenuContent align={menuAlign} className="w-48">
        <>
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => void handleCopyLink()}>
              <HugeiconsIcon icon={Copy01Icon} />
              Copy Source link
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => openLinkDialog({ kind: "report", item })}
            >
              <HugeiconsIcon icon={Bug01Icon} />
              {linkCopy.actions.reportIssue}
            </DropdownMenuItem>
            {actions.setArtwork && showChangeArtwork && (
              <DropdownMenuItem
                onClick={() =>
                  openLinkDialog({
                    kind: "artwork",
                    item,
                    setArtwork: actions.setArtwork,
                  })
                }
              >
                <HugeiconsIcon icon={AiImageEditIcon} />
                {linkCopy.actions.changeArtwork}
              </DropdownMenuItem>
            )}
            {showRefreshAction && (
              <DropdownMenuItem onClick={() => refreshLink(item.url)}>
                <HugeiconsIcon icon={Refresh01Icon} />
                {refreshActionLabel}
              </DropdownMenuItem>
            )}
            {playableLink &&
              !getMediaNodeInteractionState(playableLink).isFolder && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <HugeiconsIcon icon={ArrowUpRight01Icon} />
                    Open in
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-56">
                    <DropdownMenuGroup>
                      {PLAYER_DEFINITIONS.map((player) => (
                        <DropdownMenuItem
                          key={player.id}
                          onClick={() => {
                            const playableUrl =
                              getMediaNodeTargetOrUndefined(playableLink)
                            if (playableUrl === undefined) {
                              return
                            }
                            void openInPlayerAndLogError(
                              () =>
                                openInSpecificPlayer(
                                  {
                                    url: playableUrl,
                                    title: playableLink.label,
                                  },
                                  player
                                ),
                              {
                                url: playableUrl,
                                itemLabel: playableLink.label,
                                markOpened: () =>
                                  actions.markOpened(item.url, playableUrl),
                              }
                            )
                          }}
                        >
                          <PlayerOption player={player} />
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
          </DropdownMenuGroup>
          {showRemove && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() =>
                    openLinkDialog({
                      kind: "remove",
                      target: item,
                      onRemove: removeItem,
                    })
                  }
                >
                  <HugeiconsIcon icon={Delete02Icon} />
                  Remove saved link
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </>
          )}
        </>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default LinkItemDropdown
