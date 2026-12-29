import {
  Folder02Icon,
  PlusSignIcon,
  SubtitleIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSwitchItem,
} from "~/components/ui/dropdown-menu"
import { openAddLinkDialog } from "~/features/links/use-link-actions"
import { useIsTvBroAndroidTv } from "~/lib/use-client-profile"

export interface FolderSwitchOption {
  readonly isShown: boolean
  readonly onToggle: () => void
}

export interface FolderMenuOptions {
  readonly episodeNames?: FolderSwitchOption
  readonly folderTabs?: FolderSwitchOption
}

export const FolderMenuItems = ({
  episodeNames,
  folderTabs,
}: FolderMenuOptions) => {
  const canAddLink = !useIsTvBroAndroidTv()
  return (
    (canAddLink || episodeNames || folderTabs) && (
      <>
        <DropdownMenuGroup>
          {canAddLink && (
            <DropdownMenuItem onClick={openAddLinkDialog}>
              <HugeiconsIcon icon={PlusSignIcon} />
              Add link
            </DropdownMenuItem>
          )}
          {episodeNames && (
            <DropdownMenuSwitchItem
              checked={episodeNames.isShown}
              onCheckedChange={episodeNames.onToggle}
            >
              <HugeiconsIcon icon={SubtitleIcon} />
              Show episode names
            </DropdownMenuSwitchItem>
          )}
          {folderTabs && (
            <DropdownMenuSwitchItem
              checked={folderTabs.isShown}
              onCheckedChange={folderTabs.onToggle}
            >
              <HugeiconsIcon icon={Folder02Icon} />
              Show folders as tabs
            </DropdownMenuSwitchItem>
          )}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
      </>
    )
  )
}
