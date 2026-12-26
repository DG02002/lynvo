import { lazy, Suspense } from "react"

import type {
  LinkItemActions,
  SavedLinkRemovalTarget,
} from "~/features/links/link-item-actions"
import type { LinkViewItem } from "~/features/links/types"
import { createExternalStore, useExternalStore } from "~/lib/external-store"

const RemoveLinkAlertDialog = lazy(() =>
  import("./remove-link-alert-dialog").then((module) => ({
    default: module.RemoveLinkAlertDialog,
  }))
)
const ReportIssueDialog = lazy(() =>
  import("./report-issue-dialog").then((module) => ({
    default: module.ReportIssueDialog,
  }))
)
const ChangeArtworkDialog = lazy(() =>
  import("./change-artwork-dialog").then((module) => ({
    default: module.ChangeArtworkDialog,
  }))
)

type LinkDialog =
  | { readonly kind: "report"; readonly item: LinkViewItem }
  | {
      readonly kind: "artwork"
      readonly item: LinkViewItem
      readonly setArtwork: LinkItemActions["setArtwork"]
    }
  | {
      readonly kind: "remove"
      readonly target: SavedLinkRemovalTarget
      readonly onRemove: () => void
    }

interface LinkDialogState {
  readonly dialog: LinkDialog | null
  readonly isOpen: boolean
}

const dialogStore = createExternalStore<LinkDialogState>({
  dialog: null,
  isOpen: false,
})

export const openLinkDialog = (dialog: LinkDialog): void =>
  dialogStore.set({ dialog, isOpen: true })

const setOpen = (isOpen: boolean): void =>
  dialogStore.set({ ...dialogStore.getSnapshot(), isOpen })

export const LinkDialogs = () => {
  const { dialog, isOpen } = useExternalStore(dialogStore)
  if (!dialog) {
    return null
  }
  if (dialog.kind === "remove") {
    return (
      <Suspense fallback={null}>
        <RemoveLinkAlertDialog
          item={dialog.target}
          open={isOpen}
          onOpenChange={setOpen}
          onRemove={dialog.onRemove}
        />
      </Suspense>
    )
  }
  return (
    <Suspense fallback={null}>
      {dialog.kind === "report" ? (
        <ReportIssueDialog
          item={dialog.item}
          open={isOpen}
          onOpenChange={setOpen}
        />
      ) : (
        <ChangeArtworkDialog
          item={dialog.item}
          open={isOpen}
          onOpenChange={setOpen}
          setArtwork={dialog.setArtwork}
        />
      )}
    </Suspense>
  )
}
