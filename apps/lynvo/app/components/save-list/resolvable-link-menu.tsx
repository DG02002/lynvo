import { lazyRouteComponent } from "@tanstack/react-router"

import { LazyMenu } from "~/components/lazy-menu"
import { RowMenuTrigger } from "~/components/menu-trigger-button"
import type { MenuControls } from "~/hooks/use-card-menu-gesture"

const ResolvableLinkDropdown = lazyRouteComponent(
  () => import("./resolvable-link-dropdown")
)

export interface ResolvableLinkMenuProps {
  readonly itemLabel: string
  readonly menu: MenuControls
  readonly onCopyLink: () => Promise<void>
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
