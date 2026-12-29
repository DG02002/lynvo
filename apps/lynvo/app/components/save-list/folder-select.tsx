import { lazyRouteComponent } from "@tanstack/react-router"

import { LazyMenu } from "~/components/lazy-menu"

import { FolderSelectTrigger } from "./folder-select-trigger"
import type { FolderSelectProps } from "./folder-select-trigger"

const FolderSelectDropdown = lazyRouteComponent(
  () => import("./folder-select-dropdown")
)

export const FolderSelect = (props: FolderSelectProps) => (
  <LazyMenu
    part={FolderSelectDropdown}
    renderTrigger={(triggerProps) => (
      <FolderSelectTrigger {...props} {...triggerProps} />
    )}
  >
    <FolderSelectDropdown {...props} />
  </LazyMenu>
)
