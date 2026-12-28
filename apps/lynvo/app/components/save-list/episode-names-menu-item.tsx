import { SubtitleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import {
  DropdownMenuGroup,
  DropdownMenuSeparator,
  DropdownMenuSwitchItem,
} from "~/components/ui/dropdown-menu"

export interface EpisodeNamesOption {
  readonly isShown: boolean
  readonly onToggle: () => void
}

export const EpisodeNamesMenuItem = ({
  isShown,
  onToggle,
}: EpisodeNamesOption) => (
  <>
    <DropdownMenuGroup>
      <DropdownMenuSwitchItem checked={isShown} onCheckedChange={onToggle}>
        <HugeiconsIcon icon={SubtitleIcon} />
        Show episode names
      </DropdownMenuSwitchItem>
    </DropdownMenuGroup>
    <DropdownMenuSeparator />
  </>
)
