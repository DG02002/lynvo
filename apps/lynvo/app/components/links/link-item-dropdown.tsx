import type { Menu } from "@base-ui/react/menu"
import {
  AiImageEditIcon,
  ArrowUpRight01Icon,
  Bug01Icon,
  Delete02Icon,
  Refresh01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useMemo, useRef } from "react"

import { PlayerOption } from "~/components/player-option"
import { FolderMenuItems } from "~/components/save-list/folder-menu-items"
import { SelectMenuItem } from "~/components/save-list/select-menu-item"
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
  getGalleryGroups,
  useCanChangeArtwork,
} from "~/features/links/media-artwork"
import {
  getMediaNodeInteractionState,
  getMediaNodeTargetOrUndefined,
} from "~/features/links/media-node-interaction"
import { openInPlayerAndLogError } from "~/features/links/open-in-player"
import { useShouldAutoSaveAllLinks } from "~/features/site/settings/auto-save-links-preference"
import {
  getMenuPlacement,
  getMenuRootProps,
  keepFocusOnTrigger,
} from "~/hooks/use-card-menu-gesture"
import { copyText } from "~/lib/copy-text"
import { openInSpecificPlayer, PLAYER_DEFINITIONS } from "~/lib/player-utils"
import { useIsTvBroAndroidTv } from "~/lib/use-client-profile"

import { CopyMenuItem } from "./copy-menu-item"
import { openLinkDialog } from "./link-dialogs"
import { LinkItemMenuTrigger } from "./link-item-menu-trigger"
import type { LinkItemMenuProps } from "./link-item-menu-trigger"

const LinkItemDropdown = ({
  item,
  actions,
  showRemove = false,
  onRemoved,
  playableLink,
  isRefreshing = false,
  triggerLook,
  menu,
  showChangeArtwork = true,
  folderOptions,
}: LinkItemMenuProps) => {
  const isTv = useIsTvBroAndroidTv()
  const shouldAutoSaveAllLinks = useShouldAutoSaveAllLinks()
  const showRefreshAction = !isDirectMediaItem(item)
  const refreshActionLabel = shouldAutoSaveAllLinks
    ? "Refresh"
    : "Refresh link choices"
  const refreshLink = shouldAutoSaveAllLinks
    ? actions.softRefresh
    : actions.hardRefresh
  const artworkRequest = useMemo(
    () => getGalleryGroups([{ ...item, kind: "saved" }])[0]?.artworkRequest,
    [item]
  )
  const canChangeArtwork = useCanChangeArtwork(artworkRequest, item.artwork)
  const menuRef = useRef<Menu.Root.Actions>(null)

  const removeItem = () => {
    actions.remove(item.url, item.id)
    onRemoved?.()
  }

  return (
    <DropdownMenu actionsRef={menuRef} {...getMenuRootProps(menu)}>
      <DropdownMenuTrigger
        ref={keepFocusOnTrigger}
        render={
          <LinkItemMenuTrigger
            item={item}
            isRefreshing={isRefreshing}
            triggerLook={triggerLook}
          />
        }
      />
      <DropdownMenuContent
        {...getMenuPlacement(menu)}
        className={folderOptions ? "w-60" : "w-48"}
      >
        <>
          {folderOptions && <FolderMenuItems {...folderOptions} />}
          <DropdownMenuGroup>
            {!isTv && (
              <CopyMenuItem
                label="Copy Source link"
                copy={() => copyText(item.url)}
                menuRef={menuRef}
              />
            )}
            {!isTv && (
              <DropdownMenuItem
                onClick={() => openLinkDialog({ kind: "report", item })}
              >
                <HugeiconsIcon icon={Bug01Icon} />
                {linkCopy.actions.reportIssue}
              </DropdownMenuItem>
            )}
            {!isTv &&
              actions.setArtwork &&
              showChangeArtwork &&
              canChangeArtwork && (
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
                <SelectMenuItem />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() =>
                    openLinkDialog({
                      kind: "remove",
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
