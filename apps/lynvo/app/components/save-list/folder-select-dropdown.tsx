import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu"
import { useLinkFailure } from "~/features/links/link-failures"
import { getMenuPlacement } from "~/hooks/use-card-menu-gesture"
import { createIntentPreloadHandlers } from "~/lib/preload-intent"
import { cn } from "~/lib/utils"

import { FolderSelectTrigger } from "./folder-select-trigger"
import type { FolderChoice, FolderSelectProps } from "./folder-select-trigger"

const FolderSelectItem = ({ choice }: { readonly choice: FolderChoice }) => (
  <DropdownMenuRadioItem
    value={choice.key}
    closeOnClick
    {...createIntentPreloadHandlers(choice.onPreload)}
  >
    <span
      className={cn(
        "min-w-0 wrap-anywhere",
        useLinkFailure(choice.target) && "text-destructive"
      )}
    >
      {choice.name}
      {choice.audio && (
        <span className="block text-xs text-muted-foreground">
          {choice.audio}
        </span>
      )}
    </span>
  </DropdownMenuRadioItem>
)

const FolderSelectDropdown = (props: FolderSelectProps) => (
  <DropdownMenu defaultOpen>
    <DropdownMenuTrigger render={<FolderSelectTrigger {...props} />} />
    <DropdownMenuContent
      {...getMenuPlacement(undefined)}
      align="center"
      className="w-max max-w-[calc(100vw-2rem)] min-w-[max(12rem,var(--anchor-width))]"
    >
      <DropdownMenuRadioGroup
        value={props.selectedKey}
        onValueChange={(key) =>
          props.choices.find((choice) => choice.key === key)?.onSelect()
        }
      >
        {props.choices.map((choice) => (
          <FolderSelectItem key={choice.key} choice={choice} />
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>
)

export default FolderSelectDropdown
