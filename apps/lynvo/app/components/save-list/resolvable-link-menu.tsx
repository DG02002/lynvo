import { lazyRouteComponent } from "@tanstack/react-router"

import { LazyMenu } from "~/components/lazy-menu"
import { RowMenuTrigger } from "~/components/menu-trigger-button"

const ResolvableLinkDropdown = lazyRouteComponent(
  () => import("./resolvable-link-dropdown")
)

export interface ResolvableLinkMenuProps {
  readonly itemLabel: string
  readonly onCopyLink: () => void | Promise<void>
  readonly onRefresh: () => void
  readonly onRemove: () => void
}

export const ResolvableLinkMenu = (props: ResolvableLinkMenuProps) => (
  <LazyMenu
    part={ResolvableLinkDropdown}
    renderTrigger={(triggerProps) => (
      <RowMenuTrigger {...triggerProps} itemLabel={props.itemLabel} />
    )}
  >
    <ResolvableLinkDropdown {...props} />
  </LazyMenu>
)
