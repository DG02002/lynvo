import type { ComponentProps } from "react"

import { ExtractionFailure } from "~/components/save-list/extraction-failure"
import { ExtractionStatusTitle } from "~/components/save-list/extraction-status"
import {
  getExtractionStatusLabel,
  getExtractionStatusTitleSpec,
  getItemExtractionState,
} from "~/components/save-list/extraction-status-utils"
import { MediaListRowMeta } from "~/components/save-list/media-list-row"
import {
  getItemShowTitle,
  getRowSourceName,
} from "~/components/save-list/save-list-browser-model"
import { Button } from "~/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "~/components/ui/dialog"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { getLinkFileCount } from "~/features/links/link-metadata-accessors"
import { getSavedLinkInteractionState } from "~/features/links/saved-link-interaction"
import type { SavedLinkListItem } from "~/features/links/types"
import { clearSaveInput } from "~/features/links/use-link-actions"
import { LINK_INPUT_ID } from "~/lib/early-link-input"
import { useCurrentTimeMs } from "~/lib/use-coarse-time-bucket"

import { LinkInputSection } from "./link-input-section"

interface AddedLinkProps {
  readonly item: SavedLinkListItem
  readonly actions: LinkItemActions
  readonly isExtracting: boolean
  readonly onOpen: (item: SavedLinkListItem) => void
}

const AddedLink = ({ item, actions, isExtracting, onOpen }: AddedLinkProps) => {
  const { directLink } = getSavedLinkInteractionState(item, useCurrentTimeMs())
  const state = getItemExtractionState(item, isExtracting)
  return (
    <div
      role="status"
      aria-label="Added link"
      className="flex items-center gap-4 rounded-2xl border bg-background p-4"
    >
      <div className="min-w-0 flex-1 text-base">
        <ExtractionStatusTitle
          {...getExtractionStatusTitleSpec(item, isExtracting)}
          titleClassName="text-base"
        >
          <span className="line-clamp-2 wrap-anywhere">
            {directLink?.label || getItemShowTitle(item)}
          </span>
          {state === "failed" ? (
            <ExtractionFailure
              message={getExtractionStatusLabel(
                state,
                item.extractionStatus?.error
              )}
              onRetry={() => actions.retry(item.url)}
              className="mt-1"
            />
          ) : (
            <MediaListRowMeta
              sourceName={getRowSourceName(item, false)}
              size={directLink?.size}
              itemCount={directLink ? undefined : getLinkFileCount(item)}
            />
          )}
        </ExtractionStatusTitle>
      </div>
      {state === "complete" && (
        <Button type="button" onClick={() => onOpen(item)}>
          Open
        </Button>
      )}
    </div>
  )
}

interface AddLinkDialogProps extends Omit<AddedLinkProps, "item"> {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly input: ComponentProps<typeof LinkInputSection>
  readonly addedItem: SavedLinkListItem | undefined
}

export const AddLinkDialog = ({
  open,
  onOpenChange,
  input,
  addedItem,
  ...added
}: AddLinkDialogProps) => (
  <Dialog
    open={open}
    onOpenChange={onOpenChange}
    onOpenChangeComplete={(isOpen) => {
      if (!isOpen) {
        clearSaveInput()
      }
    }}
  >
    <DialogContent
      size="floating"
      showCloseButton={false}
      initialFocus={() => document.getElementById(LINK_INPUT_ID)}
    >
      <DialogTitle className="sr-only">Add link</DialogTitle>
      <LinkInputSection {...input} />
      {addedItem && <AddedLink item={addedItem} {...added} />}
      <DialogClose data-nav-skip className="sr-only">
        Close
      </DialogClose>
    </DialogContent>
  </Dialog>
)
