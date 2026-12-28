import { lazyRouteComponent } from "@tanstack/react-router"
import { useEffect } from "react"
import type { ComponentProps } from "react"

import { LazyWhen } from "~/components/lazy-when"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { getSavedLinkInteractionState } from "~/features/links/saved-link-interaction"
import type { SavedLinkListItem } from "~/features/links/types"
import {
  addLinkDialogStore,
  closeAddLinkDialog,
} from "~/features/links/use-link-actions"
import { useExternalStore } from "~/lib/external-store"

import type { LinkInputSection } from "./link-input-section"

const AddLinkDialog = lazyRouteComponent(
  () => import("./add-link-dialog"),
  "AddLinkDialog"
)

interface FolderAddLinkProps {
  readonly links: ReadonlyArray<SavedLinkListItem>
  readonly savedLinkId: string | null
  readonly input: ComponentProps<typeof LinkInputSection>
  readonly actions: LinkItemActions
  readonly extractingItems: ReadonlySet<string>
  readonly onOpenFolder: (itemUrl: string) => void
  readonly onOpenMedia: (item: SavedLinkListItem) => void
}

export const FolderAddLink = ({
  links,
  savedLinkId,
  input,
  actions,
  extractingItems,
  onOpenFolder,
  onOpenMedia,
}: FolderAddLinkProps) => {
  const isOpen = useExternalStore(addLinkDialogStore)
  useEffect(() => closeAddLinkDialog, [])
  const addedItem =
    savedLinkId === null
      ? undefined
      : links.find(({ id, url }) => (id || url) === savedLinkId)

  return (
    <LazyWhen part={AddLinkDialog} isNeeded={isOpen}>
      <AddLinkDialog
        open={isOpen}
        onOpenChange={addLinkDialogStore.set}
        input={input}
        actions={actions}
        addedItem={addedItem}
        isExtracting={addedItem ? extractingItems.has(addedItem.url) : false}
        onOpen={(item) => {
          closeAddLinkDialog()
          if (getSavedLinkInteractionState(item, Date.now()).directLink) {
            onOpenMedia(item)
            return
          }
          actions.markOpened(item.url, item.url)
          onOpenFolder(item.url)
        }}
      />
    </LazyWhen>
  )
}
