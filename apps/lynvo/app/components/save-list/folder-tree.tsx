import {
  ArrowDown01Icon,
  Folder02Icon,
  Folder03Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { ExpandableFilename } from "~/components/expandable-filename"
import { Button } from "~/components/ui/button"
import {
  getMediaNodeInteractionState,
  getMediaNodeKey,
  isMirrorResolvableMediaNode,
} from "~/features/links/media-node-interaction"
import { getReleaseFolderName } from "~/features/links/release-folder-name"
import { sortMediaNodes } from "~/features/links/sort-media-entries"
import type { ExtractedLink } from "~/features/links/types"
import { cn } from "~/lib/utils"

import { SaveListRowIcon } from "./media-list-row"
import { getFolderIcon, getFolderVisualState } from "./save-list-browser-model"
import type { FolderLevel } from "./save-list-browser-model"

interface FolderTreeProps {
  readonly rootLabel: string
  readonly folderPath: ReadonlyArray<FolderLevel>
  readonly links: ReadonlyArray<ExtractedLink>
  readonly onSelectRoot: () => void
  readonly onSelectFolder: (
    link: ExtractedLink,
    path: Array<FolderLevel>
  ) => void
}

interface MobileFolderTreeToggleProps {
  readonly currentFolderLabel: string
  readonly isOpen: boolean
  readonly onToggle: () => void
}

const isVisibleTreeFolder = (link: ExtractedLink) =>
  getMediaNodeInteractionState(link).isFolder &&
  !isMirrorResolvableMediaNode(link)

export const MobileFolderTreeToggle = ({
  currentFolderLabel,
  isOpen,
  onToggle,
}: MobileFolderTreeToggleProps) => (
  <Button
    type="button"
    variant="finder-row"
    size="finder-row"
    className="md:hidden"
    aria-expanded={isOpen}
    aria-label={isOpen ? "Collapse folder tree" : "Expand folder tree"}
    onClick={onToggle}
  >
    <SaveListRowIcon>
      <HugeiconsIcon
        icon={isOpen ? Folder03Icon : Folder02Icon}
        className="size-6"
      />
    </SaveListRowIcon>
    <span className="min-w-0 flex-1 truncate">
      {getReleaseFolderName(currentFolderLabel)}
    </span>
    <span className="flex size-9 shrink-0 items-center justify-center">
      <HugeiconsIcon
        icon={ArrowDown01Icon}
        className={cn("size-4 transition-transform", isOpen && "rotate-180")}
      />
    </span>
  </Button>
)

export const FolderTree = ({
  rootLabel,
  folderPath,
  links,
  onSelectRoot,
  onSelectFolder,
}: FolderTreeProps) => {
  const renderFolders = (
    folderLinks: ReadonlyArray<ExtractedLink>,
    parentPath: Array<FolderLevel>
  ) => {
    const visibleFolderLinks =
      sortMediaNodes(folderLinks).filter(isVisibleTreeFolder)
    const activeFolderIndex = visibleFolderLinks.findIndex((link) =>
      folderPath.some((folder) => folder.id === getMediaNodeKey(link))
    )

    return visibleFolderLinks.map((link, index) => {
      const linkKey = getMediaNodeKey(link)
      const path = [...parentPath, { id: linkKey, label: link.label }]
      const isCurrent = folderPath.at(-1)?.id === linkKey
      const isInPath = folderPath.some((folder) => folder.id === linkKey)
      const isLastFolder = index === visibleFolderLinks.length - 1
      const doesActiveBranchContinue = activeFolderIndex > index

      return (
        <div key={linkKey} className="relative flex min-w-0 flex-col gap-1">
          {!isLastFolder && (
            <span
              aria-hidden="true"
              className={cn(
                "absolute inset-y-0 -left-3 w-px",
                doesActiveBranchContinue ? "bg-link" : "bg-border/60"
              )}
            />
          )}
          <div
            className={cn(
              "group relative before:absolute before:top-0 before:bottom-1/2 before:-left-3 before:w-px after:absolute after:top-1/2 after:-left-3 after:h-px after:w-3",
              isInPath || doesActiveBranchContinue
                ? "before:bg-link"
                : "before:bg-border/60",
              isInPath ? "after:bg-link" : "after:bg-border/60"
            )}
          >
            <button
              data-folder-tree-button
              type="button"
              aria-label={getReleaseFolderName(link.label)}
              aria-current={isCurrent ? "page" : undefined}
              data-folder-state={getFolderVisualState(link, isInPath)}
              className={cn(
                "absolute inset-0 cursor-pointer rounded-lg transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring group-hover:bg-accent",
                isCurrent && "bg-accent"
              )}
              onClick={() => onSelectFolder(link, path)}
            />
            <div
              className={cn(
                "pointer-events-none relative flex h-auto min-h-9 w-full gap-2 whitespace-normal px-2 py-1.5 text-left text-sm font-normal transition-none group-hover:text-accent-foreground",
                isCurrent && "text-accent-foreground"
              )}
            >
              <HugeiconsIcon
                icon={getFolderIcon(link, isInPath)}
                className="shrink-0"
              />
              <ExpandableFilename
                value={getReleaseFolderName(link.label)}
                className="w-0 min-w-0 flex-1"
                isInsideActivationOverlay
              />
            </div>
          </div>
          {link.children?.some(isVisibleTreeFolder) && (
            <div className="ml-4 flex min-w-0 flex-col gap-1 pl-3">
              {renderFolders(link.children, path)}
            </div>
          )}
        </div>
      )
    })
  }

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="group relative">
        <button
          data-folder-tree-button
          type="button"
          aria-label={rootLabel}
          aria-current={folderPath.length === 0 ? "page" : undefined}
          className={cn(
            "absolute inset-0 cursor-pointer rounded-lg transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring group-hover:bg-accent",
            folderPath.length === 0 && "bg-accent"
          )}
          onClick={onSelectRoot}
        />
        <div
          className={cn(
            "pointer-events-none relative flex h-auto min-h-9 w-full gap-2 whitespace-normal px-2 py-1.5 text-left text-sm font-normal transition-none group-hover:text-accent-foreground",
            folderPath.length === 0 && "text-accent-foreground"
          )}
        >
          <HugeiconsIcon icon={Folder03Icon} className="shrink-0" />
          <ExpandableFilename
            value={rootLabel}
            className="w-0 min-w-0 flex-1"
            isInsideActivationOverlay
          />
        </div>
      </div>
      <div className="ml-4 flex min-w-0 flex-col gap-1 pl-3">
        {renderFolders(links, [])}
      </div>
    </div>
  )
}
