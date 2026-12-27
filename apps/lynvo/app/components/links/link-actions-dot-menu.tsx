import { lazyRouteComponent } from "@tanstack/react-router"

import { LazyMenu } from "~/components/lazy-menu"
import { RowMenuTrigger } from "~/components/menu-trigger-button"
import type { PlayerDefinition } from "~/lib/player-utils"

const LinkActionsDropdown = lazyRouteComponent(
  () => import("./link-actions-dropdown")
)

interface LinkActionsRemoveRequest {
  readonly url: string
  readonly id?: string
  readonly onRemove: () => void
}

export interface LinkActionsDotMenuProps {
  readonly itemLabel: string
  readonly onCopyLink: () => void | Promise<void>
  readonly resolveCopyLink?: () => Promise<string>
  readonly onOpenInPlayer: (player: PlayerDefinition) => void
  readonly onRefresh?: () => void
  readonly isPlayable?: boolean
  readonly removeRequest?: LinkActionsRemoveRequest
  readonly removeLabel?: string
}

export const LinkActionsDotMenu = (props: LinkActionsDotMenuProps) => (
  <LazyMenu
    part={LinkActionsDropdown}
    renderTrigger={(triggerProps) => (
      <RowMenuTrigger
        {...triggerProps}
        itemLabel={props.itemLabel}
        onClick={(event) => {
          event.stopPropagation()
          triggerProps.onClick()
        }}
      />
    )}
  >
    <LinkActionsDropdown {...props} />
  </LazyMenu>
)
