import { lazyRouteComponent } from "@tanstack/react-router"

import { LazyWhen } from "~/components/lazy-when"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import type { LinkViewItem } from "~/features/links/types"
import { BACK_DISMISS_PRIORITY, useBackDismiss } from "~/hooks/use-back-dismiss"
import { createExternalStore, useExternalStore } from "~/lib/external-store"

import type { RemovalCopy } from "./remove-link-alert-dialog"

const RemoveLinkAlertDialog = lazyRouteComponent(
  () => import("./remove-link-alert-dialog"),
  "RemoveLinkAlertDialog"
)
const ReportIssueDialog = lazyRouteComponent(
  () => import("./report-issue-dialog"),
  "ReportIssueDialog"
)
const ChangeArtworkDialog = lazyRouteComponent(
  () => import("./change-artwork-dialog"),
  "ChangeArtworkDialog"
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
      readonly copy?: RemovalCopy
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
  useBackDismiss(isOpen, () => setOpen(false), BACK_DISMISS_PRIORITY.dialog)
  return (
    <>
      <LazyWhen
        part={RemoveLinkAlertDialog}
        isNeeded={dialog?.kind === "remove"}
      >
        {dialog?.kind === "remove" && (
          <RemoveLinkAlertDialog
            copy={dialog.copy}
            open={isOpen}
            onOpenChange={setOpen}
            onRemove={dialog.onRemove}
          />
        )}
      </LazyWhen>
      <LazyWhen part={ReportIssueDialog} isNeeded={dialog?.kind === "report"}>
        {dialog?.kind === "report" && (
          <ReportIssueDialog
            item={dialog.item}
            open={isOpen}
            onOpenChange={setOpen}
          />
        )}
      </LazyWhen>
      <LazyWhen
        part={ChangeArtworkDialog}
        isNeeded={dialog?.kind === "artwork"}
      >
        {dialog?.kind === "artwork" && (
          <ChangeArtworkDialog
            item={dialog.item}
            open={isOpen}
            onOpenChange={setOpen}
            setArtwork={dialog.setArtwork}
          />
        )}
      </LazyWhen>
    </>
  )
}
