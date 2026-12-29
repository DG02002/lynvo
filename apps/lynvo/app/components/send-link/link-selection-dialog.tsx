import React from "react"

import { Dialog, DialogContent } from "~/components/ui/dialog"
import { getMediaNodeKey } from "~/features/links/media-node-interaction"
import type { ExtractedLink } from "~/features/links/types"

import { LinkSelectionFooter } from "./link-selection-footer"
import { LinkSelectionHeader } from "./link-selection-header"
import { LinkSelectionTree } from "./link-selection-tree"
import {
  collectLinkAndDescendantIds,
  collectSelectableLinkIds,
  collectSelectedLinks,
  isAllChildrenSelected,
} from "./link-selection-utils"

const EMPTY_PRE_SELECTED_IDS: Array<string> = []

interface LinkSelectionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  links: Array<ExtractedLink>
  onConfirm: (selectedLinks: Array<ExtractedLink>) => void
  onExpandFolder?: (
    linkId: string,
    linkUrl: string
  ) => Promise<Array<ExtractedLink> | null>
  onClose?: (selectedIds: Array<string>) => void
  pluginIcon?: string
  pluginName?: string
  pageTitle?: string
  audioInfo?: string
  preSelectedIds?: Array<string>
}

const findLink = (
  items: Array<ExtractedLink>,
  targetId: string
): ExtractedLink | undefined => {
  for (const item of items) {
    const itemId = getMediaNodeKey(item)
    if (itemId === targetId) {
      return item
    }
    if (item.children) {
      const found = findLink(item.children, targetId)
      if (found) {
        return found
      }
    }
  }
  return undefined
}

export function LinkSelectionDialog({
  open,
  onOpenChange,
  links,
  onConfirm,
  onExpandFolder,
  onClose,
  pluginIcon,
  pluginName,
  pageTitle,
  audioInfo,
  preSelectedIds = EMPTY_PRE_SELECTED_IDS,
}: LinkSelectionDialogProps) {
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(
    () => new Set(preSelectedIds)
  )
  const selectableIds = React.useMemo(
    () => collectSelectableLinkIds(links),
    [links]
  )
  const isAllSelected =
    selectableIds.length > 0 && selectableIds.every((id) => selectedIds.has(id))
  const selectedCount = selectableIds.filter((id) => selectedIds.has(id)).length

  const [prevOpen, setPrevOpen] = React.useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setSelectedIds(new Set(preSelectedIds))
    }
  }

  const handleToggleSelect = React.useCallback(
    (id: string) => {
      setSelectedIds((prev) => {
        const next = new Set(prev)

        const targetLink = findLink(links, id)
        if (!targetLink) {
          if (next.has(id)) {
            next.delete(id)
          } else {
            next.add(id)
          }
          return next
        }

        const descendantIds = collectSelectableLinkIds([targetLink])
        const isSelecting = !isAllChildrenSelected(targetLink, prev)

        if (isSelecting) {
          descendantIds.forEach((dId) => next.add(dId))
        } else {
          descendantIds.forEach((dId) => next.delete(dId))

          const deselectParents = (
            items: Array<ExtractedLink>,
            targetId: string
          ): boolean => {
            for (const item of items) {
              const itemId = getMediaNodeKey(item)
              if (itemId === targetId) {
                return true
              }
              if (item.children) {
                const containsTarget = deselectParents(item.children, targetId)
                if (containsTarget) {
                  next.delete(itemId)
                  return true
                }
              }
            }
            return false
          }
          deselectParents(links, id)
        }

        return next
      })
    },
    [links]
  )

  const handleConfirm = () => {
    onConfirm(collectSelectedLinks(links, selectedIds))
    onOpenChange(false)
  }

  const handleToggleSelectAll = () => {
    setSelectedIds((currentSelectedIds) => {
      if (selectableIds.every((id) => currentSelectedIds.has(id))) {
        return new Set()
      }
      return new Set(selectableIds)
    })
  }

  const handleExpandFolder = React.useCallback(
    async (linkId: string, linkUrl: string) => {
      if (!onExpandFolder) {
        return false
      }
      const resolvedChildren = await onExpandFolder(linkId, linkUrl)
      if (resolvedChildren === null) {
        return false
      }

      setSelectedIds((currentSelectedIds) => {
        if (!currentSelectedIds.has(linkId)) {
          return currentSelectedIds
        }
        const nextSelectedIds = new Set(currentSelectedIds)
        for (const child of resolvedChildren) {
          for (const descendantId of collectLinkAndDescendantIds(child)) {
            nextSelectedIds.add(descendantId)
          }
        }
        return nextSelectedIds
      })
      return true
    },
    [onExpandFolder]
  )

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      onClose?.([...selectedIds])
    }
    onOpenChange(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        data-tvbro-scrollable-dialog="full"
        showCloseButton={false}
        size="sheet"
        className="flex h-svh max-h-none w-screen min-w-0 max-w-none flex-col overflow-hidden sm:h-auto sm:max-h-[85vh] sm:w-[calc(100vw-2rem)] md:w-[calc(100vw-4rem)] md:max-w-[60rem]"
      >
        <LinkSelectionHeader
          pluginIcon={pluginIcon}
          pluginName={pluginName}
          pageTitle={pageTitle}
          audioInfo={audioInfo}
        />

        <div
          data-tvbro-dialog-body
          className="min-w-0 flex-1 overflow-y-auto bg-popover px-4 py-4 md:px-8 md:py-6"
        >
          <LinkSelectionTree
            links={links}
            selectedIds={selectedIds}
            onToggleSelect={handleToggleSelect}
            onExpandFolder={onExpandFolder ? handleExpandFolder : undefined}
          />
        </div>

        <LinkSelectionFooter
          selectableCount={selectableIds.length}
          isAllSelected={isAllSelected}
          selectedCount={selectedCount}
          onToggleSelectAll={handleToggleSelectAll}
          onConfirm={handleConfirm}
        />
      </DialogContent>
    </Dialog>
  )
}
