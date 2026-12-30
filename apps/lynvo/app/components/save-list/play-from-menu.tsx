import { ServerStack01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { ServerMenuLabel } from "~/components/links/server-menu-label"
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "~/components/ui/dropdown-menu"
import type { ServerFailure } from "~/features/links/link-failures"
import { getMediaNodeTarget } from "~/features/links/media-node-interaction"
import { getServerName } from "~/features/links/server-pick"
import type { ExtractedLink } from "~/features/links/types"

interface PlayFromMenuProps {
  readonly servers: ReadonlyArray<ExtractedLink>
  readonly serverFailures?: ReadonlyArray<ServerFailure>
  readonly onOpenServer: (server: ExtractedLink) => void
}

export const PlayFromMenu = ({
  servers,
  serverFailures,
  onOpenServer,
}: PlayFromMenuProps) => {
  const playableServers = servers.filter(({ copyOnly }) => !copyOnly)
  return (
    playableServers.length > 0 && (
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <HugeiconsIcon icon={ServerStack01Icon} />
          Play from
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="w-64">
          {playableServers.map((server) => {
            const target = getMediaNodeTarget(server)
            return (
              <DropdownMenuItem
                key={target}
                onClick={() => onOpenServer(server)}
              >
                <ServerMenuLabel
                  name={getServerName(server)}
                  target={target}
                  failures={serverFailures}
                />
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    )
  )
}
