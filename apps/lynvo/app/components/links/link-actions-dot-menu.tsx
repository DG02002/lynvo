import { lazyRouteComponent } from "@tanstack/react-router"

import { LazyMenu } from "~/components/lazy-menu"
import { RowMenuTrigger } from "~/components/menu-trigger-button"
import type { MenuControls } from "~/hooks/use-card-menu-gesture"
import type { PlayerDefinition } from "~/lib/player-utils"

import type { RemovalCopy } from "./remove-link-alert-dialog"

const LinkActionsDropdown = lazyRouteComponent(
  () => import("./link-actions-dropdown")
)

interface LinkActionsRemoveRequest {
  readonly label: string
  readonly copy: RemovalCopy
  readonly onRemove: () => void
}

export interface LinkActionsDotMenuProps {
  readonly itemLabel: string
  readonly menu: MenuControls
  readonly onCopyLink?: () => Promise<void>
  readonly resolveCopyLink?: () => Promise<string>
  readonly onOpenInPlayer: (player: PlayerDefinition) => void
  readonly onRefresh?: () => void
  readonly isPlayable?: boolean
  readonly removeRequest?: LinkActionsRemoveRequest
}

export const LinkActionsDotMenu = (props: LinkActionsDotMenuProps) => (
  <LazyMenu
    isOpen={props.menu.isOpen}
    onOpen={() => props.menu.setOpen(true)}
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
