import { ArrowDown01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { ComponentProps } from "react"

import { TAB_CLASS } from "~/components/tab-strip"
import { useExtractingKeys } from "~/features/links/use-link-actions"
import { cn } from "~/lib/utils"

export interface FolderChoice {
  readonly key: string
  readonly name: string
  readonly target?: string
  readonly onSelect: () => void
  readonly onPreload: () => void
}

export interface FolderSelectProps {
  readonly levelKey: string
  readonly choices: ReadonlyArray<FolderChoice>
  readonly selectedKey: string
  readonly isCompact?: boolean
}

const getShortSeasonName = (name: string): string =>
  name.replace(
    /^season\s*(\d+)$/i,
    (_, season: string) => `S${season.padStart(2, "0")}`
  )

export const FolderSelectTrigger = ({
  choices,
  selectedKey,
  levelKey: _levelKey,
  isCompact = false,
  ...props
}: FolderSelectProps & Omit<ComponentProps<"button">, "className">) => {
  const isResolving =
    useExtractingKeys(choices.flatMap(({ target }) => target ?? [])).size > 0
  const name = choices.find(({ key }) => key === selectedKey)?.name ?? ""
  return (
    <button
      {...props}
      type="button"
      aria-label={`Folder: ${name}`}
      aria-busy={isResolving}
      className={cn(
        TAB_CLASS,
        "min-w-0 shrink cursor-pointer px-3 bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
        isResolving && "loading-skeleton-pulse"
      )}
    >
      <span className="truncate">
        {isCompact ? getShortSeasonName(name) : name}
      </span>
      <HugeiconsIcon
        icon={ArrowDown01Icon}
        strokeWidth={2}
        className="size-4 shrink-0 text-muted-foreground"
      />
    </button>
  )
}
