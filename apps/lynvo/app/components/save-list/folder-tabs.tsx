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
      <span className="max-w-72 truncate">{name}</span>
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

export const FolderTabs = ({
  levels,
  getFolderName,
  onSelectFolder,
  onPreloadFolder,
}: FolderTabsProps) => (
  <div
    data-folder-tabs
    className="sticky top-0 z-10 shrink-0 border-b bg-background"
  >
    <div className="flex flex-col gap-2 py-3">
      {levels.map(({ parentPath, folders, selectedKey }) => (
        <TabStrip
          key={parentPath.length}
          label="Folders"
          className="px-3 md:px-4"
        >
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
              name={getFolderName(link.label, parentPath)}
            />
          )
        )
      })
    )}
  </div>
)
