import { lazy } from "react"

import { LazyMenu } from "~/components/lazy-menu"
import { RowMenuTrigger } from "~/components/menu-trigger-button"

const loadDropdown = () => import("./resolvable-link-dropdown")
const ResolvableLinkDropdown = lazy(loadDropdown)

export interface ResolvableLinkMenuProps {
  readonly itemLabel: string
  readonly onCopyLink: () => void | Promise<void>
  readonly onRefresh: () => void
  readonly onRemove: () => void
}

export const ResolvableLinkMenu = (props: ResolvableLinkMenuProps) => (
  <LazyMenu
    preload={loadDropdown}
    renderTrigger={(triggerProps) => (
      <RowMenuTrigger {...triggerProps} itemLabel={props.itemLabel} />
    )}
  >
    <ResolvableLinkDropdown {...props} />
  </LazyMenu>
)
