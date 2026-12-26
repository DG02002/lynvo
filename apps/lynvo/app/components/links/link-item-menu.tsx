import {
  AiImageEditIcon,
  ArrowUpRight01Icon,
  Bug01Icon,
  Copy01Icon,
  Delete02Icon,
  MoreHorizontalIcon,
  Refresh01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import React from "react"

import { MenuTriggerButton } from "~/components/menu-trigger-button"
import type { MenuTriggerLook } from "~/components/menu-trigger-button"
import { PlayerOption } from "~/components/player-option"
import { Spinner } from "~/components/spinner"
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
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { isDirectMediaItem } from "~/features/links/link-metadata-accessors"
import {
  getMediaNodeInteractionState,
  getMediaNodeTargetOrUndefined,
} from "~/features/links/media-node-interaction"
import { openInPlayerAndLogError } from "~/features/links/open-in-player"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"
import { useShouldAutoSaveAllLinks } from "~/features/site/settings/auto-save-links-preference"
import { notifyClipboardWrite } from "~/lib/clipboard-events"
import {
  openInSpecificPlayerForHandoff,
  PLAYER_DEFINITIONS,
} from "~/lib/player-utils"
import { showErrorToast, showLinkCopiedToast } from "~/lib/toast-notifications"

import { ChangeArtworkDialog } from "./change-artwork-dialog"
import { RemoveLinkAlertDialog } from "./remove-link-alert-dialog"
import { ReportIssueDialog } from "./report-issue-dialog"

const MENU_LABEL_MAX_LENGTH = 80

const getMenuItemLabel = (item: LinkViewItem): string => {
  if (item.title) {
    return item.title
  }
  const label = item.url
  return label.length > MENU_LABEL_MAX_LENGTH
    ? `${label.slice(0, MENU_LABEL_MAX_LENGTH - 1)}…`
    : label
}

interface LinkItemMenuProps {
  item: LinkViewItem
  actions: LinkItemActions
  showRemove?: boolean
  onRemoved?: () => void
  playableLink?: ExtractedLink
  isRefreshing?: boolean
  triggerLook: MenuTriggerLook
  menuOpen?: boolean
  onMenuOpenChange?: (open: boolean) => void
  onMenuOpenChangeComplete?: (open: boolean) => void
  /** "start" when the trigger sits at a pointer, so the menu opens beside it. */
  menuAlign?: "start" | "end"
  /** Group member rows share the group's artwork; only the library card owns the pick. */
  showChangeArtwork?: boolean
}

export const LinkItemMenu = ({
  item,
  actions,
  showRemove = false,
  onRemoved,
  playableLink,
  isRefreshing = false,
  triggerLook,
  menuOpen,
  onMenuOpenChange,
  onMenuOpenChangeComplete,
  menuAlign = "end",
  showChangeArtwork = true,
}: LinkItemMenuProps) => {
  const [isRemoveDialogOpen, setIsRemoveDialogOpen] = React.useState(false)
  const [isReportDialogOpen, setIsReportDialogOpen] = React.useState(false)
  const [isArtworkDialogOpen, setIsArtworkDialogOpen] = React.useState(false)
  const shouldAutoSaveAllLinks = useShouldAutoSaveAllLinks()
  const itemLabel = getMenuItemLabel(item)
  // A Direct Media item is its own playable link; re-extraction cannot change
  // it, so the refresh action would only burn an extraction.
  const showRefreshAction = !isDirectMediaItem(item)
  const refreshActionLabel = shouldAutoSaveAllLinks
    ? "Refresh"
    : "Refresh link choices"
  const refreshingLabel = shouldAutoSaveAllLinks
    ? `Refreshing ${itemLabel}…`
    : `Refreshing link choices for ${itemLabel}…`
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
    <>
      <DropdownMenu
        open={menuOpen}
        onOpenChange={onMenuOpenChange}
        onOpenChangeComplete={onMenuOpenChangeComplete}
      >
        <DropdownMenuTrigger
          render={
            <MenuTriggerButton
              look={triggerLook}
              disabled={isRefreshing}
              aria-label={
                isRefreshing ? refreshingLabel : `Open menu for ${itemLabel}`
              }
              className="shrink-0"
            >
              {isRefreshing ? (
                <Spinner aria-hidden="true" />
              ) : (
                <HugeiconsIcon icon={MoreHorizontalIcon} />
              )}
              <span className="sr-only">
                {isRefreshing ? refreshingLabel : `Open menu for ${itemLabel}`}
              </span>
            </MenuTriggerButton>
          }
        />
        <DropdownMenuContent align={menuAlign} className="w-48">
          <>
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => void handleCopyLink()}>
                <HugeiconsIcon icon={Copy01Icon} />
                Copy Source link
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setIsReportDialogOpen(true)}>
                <HugeiconsIcon icon={Bug01Icon} />
                {linkCopy.actions.reportIssue}
              </DropdownMenuItem>
              {actions.setArtwork && showChangeArtwork && (
                <DropdownMenuItem onClick={() => setIsArtworkDialogOpen(true)}>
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
                                  openInSpecificPlayerForHandoff(
                                    playableUrl,
                                    player
                                  ),
                                {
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
                    onClick={() => setIsRemoveDialogOpen(true)}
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
      <RemoveLinkAlertDialog
        item={item}
        open={isRemoveDialogOpen}
        onOpenChange={setIsRemoveDialogOpen}
        onRemove={removeItem}
      />
      <ReportIssueDialog
        item={item}
        open={isReportDialogOpen}
        onOpenChange={setIsReportDialogOpen}
      />
      <ChangeArtworkDialog
        item={item}
        open={isArtworkDialogOpen}
        onOpenChange={setIsArtworkDialogOpen}
        setArtwork={actions.setArtwork}
      />
    </>
  )
}
