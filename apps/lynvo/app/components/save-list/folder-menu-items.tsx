import { PlusSignIcon, SubtitleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSwitchItem,
} from "~/components/ui/dropdown-menu"
import { openAddLinkDialog } from "~/features/links/use-link-actions"
import { useIsTvBroAndroidTv } from "~/lib/use-client-profile"

export interface EpisodeNamesOption {
  readonly isShown: boolean
  readonly onToggle: () => void
}

export interface FolderMenuOptions {
  readonly episodeNames?: EpisodeNamesOption
}

export const FolderMenuItems = ({ episodeNames }: FolderMenuOptions) => {
  const canAddLink = !useIsTvBroAndroidTv()
  return (
    (canAddLink || episodeNames) && (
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
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
      </>
    )
  )
}
