import { lazyRouteComponent } from "@tanstack/react-router"

import { LazyMenu } from "~/components/lazy-menu"
import { RowMenuTrigger } from "~/components/menu-trigger-button"
import type { ServerFailure } from "~/features/links/link-failures"
import type { ExtractedLink } from "~/features/links/types"
import type { MenuControls } from "~/hooks/use-card-menu-gesture"
import type { PlayerDefinition } from "~/lib/player-utils"

const ResolvableLinkDropdown = lazyRouteComponent(
  () => import("./resolvable-link-dropdown")
)

export interface ResolvableLinkMenuProps {
  readonly itemLabel: string
  readonly menu: MenuControls
  readonly link: ExtractedLink
  readonly sourceUrl: string
  readonly servers: ReadonlyArray<ExtractedLink>
  readonly serverFailures?: ReadonlyArray<ServerFailure>
  readonly onOpenServer: (server: ExtractedLink) => void
  readonly onOpenInPlayer: (player: PlayerDefinition) => void
  readonly onRefresh: () => void
  readonly onRemove: () => void
}

export const ResolvableLinkMenu = (props: ResolvableLinkMenuProps) => (
  <LazyMenu
    isOpen={props.menu.isOpen}
    onOpen={() => props.menu.setOpen(true)}
    part={ResolvableLinkDropdown}
    renderTrigger={(triggerProps) => (
      <RowMenuTrigger {...triggerProps} itemLabel={props.itemLabel} />
    )}
  >
    <ResolvableLinkDropdown {...props} />
  </LazyMenu>
)
