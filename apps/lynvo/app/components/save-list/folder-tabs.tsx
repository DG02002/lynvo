import { useLayoutEffect, useRef } from "react"

import { TAB_CLASS, TabStrip } from "~/components/tab-strip"
import { useLinkFailure } from "~/features/links/link-failures"
import {
  getMediaNodeKey,
  getMediaNodeTargetOrUndefined,
} from "~/features/links/media-node-interaction"
import type { ExtractedLink } from "~/features/links/types"
import { useIsExtracting } from "~/features/links/use-link-actions"
import { createIntentPreloadHandlers } from "~/lib/preload-intent"
import { cn } from "~/lib/utils"

import type { FolderTabLevel } from "./folder-tab-levels"
import { ItemFailureNote } from "./item-failure-note"
import type { FolderLevel } from "./save-list-browser-model"

interface FolderTabProps {
  readonly link: ExtractedLink
  readonly name: string
  readonly isSelected: boolean
  readonly onSelect: () => void
  readonly onPreload: () => void
}

const revealTab = (tab: HTMLElement): void => {
  const scroller = tab.parentElement?.parentElement
  if (!scroller) {
    return
  }
  const tabBox = tab.getBoundingClientRect()
  const scrollerBox = scroller.getBoundingClientRect()
  if (tabBox.left < scrollerBox.left || tabBox.right > scrollerBox.right) {
    scroller.scrollLeft +=
      (tabBox.left + tabBox.right - scrollerBox.left - scrollerBox.right) / 2
  }
}

const FolderTab = ({
  link,
  name,
  isSelected,
  onSelect,
  onPreload,
}: FolderTabProps) => {
  const tabRef = useRef<HTMLButtonElement>(null)
  const target = getMediaNodeTargetOrUndefined(link)
  const isResolving = useIsExtracting(target)
  const hasFailed = useLinkFailure(target) !== undefined

  useLayoutEffect(() => {
    if (isSelected && tabRef.current) {
      revealTab(tabRef.current)
    }
  }, [isSelected])

  return (
    <button
      ref={tabRef}
      type="button"
      title={name}
      aria-current={isSelected ? "page" : undefined}
      aria-busy={isResolving}
      className={cn(
        TAB_CLASS,
        "cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
        isResolving && "loading-skeleton-pulse",
        hasFailed && "bg-destructive/15"
      )}
      onClick={onSelect}
      {...createIntentPreloadHandlers(onPreload)}
    >
      <span className="max-w-32 truncate">{name}</span>
    </button>
  )
}

interface FolderTabsProps {
  readonly levels: ReadonlyArray<FolderTabLevel>
  readonly getFolderName: (
    label: string,
    parentPath: ReadonlyArray<FolderLevel>
  ) => string
  readonly onSelectFolder: (
    link: ExtractedLink,
    path: Array<FolderLevel>
  ) => void
  readonly onPreloadFolder: (
    link: ExtractedLink,
    parentPath: ReadonlyArray<FolderLevel>
  ) => void
}

type FolderTabStripProps = Omit<FolderTabsProps, "levels"> & {
  readonly level: FolderTabLevel
}

const FolderTabStrip = ({
  level: { parentPath, folders, selectedKey },
  getFolderName,
  onSelectFolder,
  onPreloadFolder,
}: FolderTabStripProps) => (
  <TabStrip label="Folders" className="px-3 md:px-4">
    {folders.map((link) => {
      const key = getMediaNodeKey(link)
      return (
        <FolderTab
          key={key}
          link={link}
          name={getFolderName(link.label, parentPath)}
          isSelected={key === selectedKey}
          onSelect={() =>
            onSelectFolder(link, [
              ...parentPath,
              { id: key, label: link.label },
            ])
          }
          onPreload={() => onPreloadFolder(link, parentPath)}
        />
      )
    })}
  </TabStrip>
)

export const HeaderFolderTabs = ({ levels, ...props }: FolderTabsProps) => {
  const [firstLevel] = levels
  return (
    <div data-folder-tabs className="min-w-0 content-center">
      {firstLevel && (
        <div className="hidden md:block">
          <FolderTabStrip level={firstLevel} {...props} />
        </div>
      )}
    </div>
  )
}

export const FolderTabs = ({
  levels,
  isFirstLevelInHeader,
  ...props
}: FolderTabsProps & { readonly isFirstLevelInHeader: boolean }) => (
  <div data-folder-tabs className="sticky top-0 z-10 shrink-0 bg-background">
    <div
      className={cn(
        "flex flex-col gap-2 border-b py-3",
        isFirstLevelInHeader && levels.length === 1 && "md:hidden"
      )}
    >
      {levels.map((level, index) => (
        <div
          key={level.parentPath.length}
          className={cn(isFirstLevelInHeader && index === 0 && "md:hidden")}
        >
          <FolderTabStrip level={level} {...props} />
        </div>
      ))}
    </div>
    {levels.flatMap(({ parentPath, folders }) =>
      folders.map((link) => {
        const target = getMediaNodeTargetOrUndefined(link)
        return (
          target !== undefined && (
            <ItemFailureNote
              key={getMediaNodeKey(link)}
              target={target}
              name={props.getFolderName(link.label, parentPath)}
            />
          )
        )
      })
    )}
  </div>
)
