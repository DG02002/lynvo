import { ArrowUpRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PlayerOption } from "~/components/player-option"
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "~/components/ui/dropdown-menu"
import { PLAYER_DEFINITIONS } from "~/lib/player-utils"
import type { PlayerDefinition } from "~/lib/player-utils"

interface OpenInMenuProps {
  readonly onOpenInPlayer: (player: PlayerDefinition) => void
}

export const OpenInMenu = ({ onOpenInPlayer }: OpenInMenuProps) => (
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
)
