import { useLayoutEffect, useRef } from "react"

import { TAB_CLASS, TabStrip } from "~/components/tab-strip"
import { useLinkFailure } from "~/features/links/link-failures"
import {
  getMediaNodeKey,
  getMediaNodeTargetOrUndefined,
} from "~/features/links/media-node-interaction"
import { splitFolderAudio } from "~/features/links/release-folder-name"
import type { ExtractedLink } from "~/features/links/types"
import { useIsExtracting } from "~/features/links/use-link-actions"
import { createIntentPreloadHandlers } from "~/lib/preload-intent"
import { cn } from "~/lib/utils"

import { FolderLabel, getShortAudio } from "./folder-label"
import { FolderSelect } from "./folder-select"
import type { FolderChoice, FolderSelectProps } from "./folder-select-trigger"
import type { FolderTabLevel } from "./folder-tab-levels"
import { ItemFailureNote } from "./item-failure-note"
import type { FolderLevel } from "./save-list-browser-model"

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

interface FolderTabProps {
  readonly choice: FolderChoice
  readonly isSelected: boolean
}

const FolderTab = ({
  choice: { name, audio, target, onSelect, onPreload },
  isSelected,
}: FolderTabProps) => {
  const tabRef = useRef<HTMLButtonElement>(null)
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
      title={audio ? `${name} · ${audio}` : name}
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
      <FolderLabel
        name={name}
        audio={audio && getShortAudio(audio)}
        className="max-w-32"
      />
    </button>
  )
}

const FolderTabStrip = ({ choices, selectedKey }: FolderSelectProps) => (
  <TabStrip label="Folders" className="px-4">
    {choices.map((choice) => (
      <FolderTab
        key={choice.key}
        choice={choice}
        isSelected={choice.key === selectedKey}
      />
    ))}
  </TabStrip>
)

interface FolderTabSource {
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

export const getFolderSelects = ({
  levels,
  getFolderName,
  onSelectFolder,
  onPreloadFolder,
}: FolderTabSource): ReadonlyArray<FolderSelectProps> =>
  levels.map(({ parentPath, folders, selectedKey }) => ({
    levelKey: parentPath.map(({ id }) => id).join("/"),
    selectedKey,
    choices: folders.map((link) => {
      const key = getMediaNodeKey(link)
      const { name, audio } = splitFolderAudio(link.label)
      return {
        key,
        name: getFolderName(name, parentPath),
        audio,
        target: getMediaNodeTargetOrUndefined(link),
        onSelect: () =>
          onSelectFolder(link, [...parentPath, { id: key, label: link.label }]),
        onPreload: () => onPreloadFolder(link, parentPath),
      }
    }),
  }))

interface FolderTabsProps {
  readonly selects: ReadonlyArray<FolderSelectProps>
}

export const HeaderFolderSelect = ({ selects }: FolderTabsProps) => {
  const [firstSelect] = selects
  return firstSelect && selects.length === 1 ? (
    <div
      data-folder-selects
      className="flex min-w-0 items-center justify-center md:hidden"
    >
      <FolderSelect {...firstSelect} />
    </div>
  ) : null
}

export const StackedFolderSelects = ({ selects }: FolderTabsProps) => (
  <div data-folder-selects className="flex flex-col gap-2">
    {selects.map((select) => (
      <FolderSelect key={select.levelKey} {...select} isWide />
    ))}
  </div>
)

export const HeaderFolderTabs = ({ selects }: FolderTabsProps) => {
  const [firstSelect] = selects
  return (
    <div data-folder-tabs className="hidden min-w-0 content-center md:block">
      {firstSelect && <FolderTabStrip {...firstSelect} />}
    </div>
  )
}

export const FolderTabs = ({
  selects,
  isFirstLevelInHeader,
}: FolderTabsProps & { readonly isFirstLevelInHeader: boolean }) => {
  const strips = isFirstLevelInHeader ? selects.slice(1) : selects
  return (
    <div data-folder-tabs className="shrink-0">
      {!isFirstLevelInHeader && selects.length > 1 && (
        <div className="border-b px-4 py-3 md:hidden">
          <StackedFolderSelects selects={selects} />
        </div>
      )}
      {strips.length > 0 && (
        <div className="hidden flex-col gap-2 border-b py-3 md:flex">
          {strips.map((select) => (
            <FolderTabStrip key={select.levelKey} {...select} />
          ))}
        </div>
      )}
      {selects.flatMap(({ choices }) =>
        choices.map(
          ({ key, target, name }) =>
            target !== undefined && (
              <ItemFailureNote key={key} target={target} name={name} />
            )
        )
      )}
    </div>
  )
}
