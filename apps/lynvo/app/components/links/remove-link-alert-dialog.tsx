import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"

export interface RemovalCopy {
  readonly title: string
  readonly description: string
  readonly confirmLabel: string
}

const SAVED_LINK_COPY: RemovalCopy = {
  title: "Remove this link?",
  description:
    "This removes the link from your library. You can save it again from the source link.",
  confirmLabel: "Remove",
}

interface RemoveLinkAlertDialogProps {
  readonly copy?: RemovalCopy
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly onRemove: () => void
}

export const RemoveLinkAlertDialog = ({
  copy = SAVED_LINK_COPY,
  open,
  onOpenChange,
  onRemove,
}: RemoveLinkAlertDialogProps) => (
  <ConfirmationAlertDialog
    open={open}
    onOpenChange={onOpenChange}
    title={copy.title}
    description={copy.description}
    confirmLabel={copy.confirmLabel}
    confirmVariant="destructive"
    onConfirm={() => {
      onRemove()
      onOpenChange(false)
    }}
  />
)
