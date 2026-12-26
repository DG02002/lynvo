import { TickDouble02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"

interface OpenedConfirmationDialogProps {
  readonly confirmation: OpenedConfirmationDetail | null
  readonly onClose: () => void
}

const OpenedConfirmationDialog = ({
  confirmation,
  onClose,
}: OpenedConfirmationDialogProps) => {
  return (
    <ConfirmationAlertDialog
      open={confirmation !== null}
      onOpenChange={(open) => !open && onClose()}
      title="Mark as watched?"
      description={
        confirmation
          ? `Did you watch "${confirmation.itemLabel}"?`
          : "Did you watch this item?"
      }
      media={
        <HugeiconsIcon
          icon={TickDouble02Icon}
          className="mx-auto size-16 text-opened"
        />
      }
      confirmLabel="Mark as watched"
      cancelLabel="Not yet"
      onConfirm={() => {
        confirmation?.markOpened()
        onClose()
      }}
    />
  )
}

export default OpenedConfirmationDialog
