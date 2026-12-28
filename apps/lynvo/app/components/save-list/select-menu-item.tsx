import { CheckmarkSquare02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DropdownMenuItem } from "~/components/ui/dropdown-menu"

import { useRowSelection } from "./row-selection"

export const SelectMenuItem = () => {
  const selection = useRowSelection()
  return (
    selection && (
      <DropdownMenuItem onClick={() => selection.start()}>
        <HugeiconsIcon icon={CheckmarkSquare02Icon} />
        Select
      </DropdownMenuItem>
    )
  )
}
