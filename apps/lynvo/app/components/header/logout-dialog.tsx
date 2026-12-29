import { Logout05Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"
import { BACK_DISMISS_PRIORITY, useBackDismiss } from "~/hooks/use-back-dismiss"

export const LogoutDialog = ({
  open,
  onOpenChange,
  email,
  onLogout,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  email: string
  onLogout: () => void
}) => {
  useBackDismiss(open, () => onOpenChange(false), BACK_DISMISS_PRIORITY.dialog)
  return (
    <ConfirmationAlertDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Sign out of Lynvo?"
      media={
        <HugeiconsIcon
          icon={Logout05Icon}
          className="mx-auto size-16 text-destructive"
        />
      }
      description={<>Signed in as {email}.</>}
      confirmLabel="Sign out"
      confirmVariant="destructive"
      onConfirm={onLogout}
    />
  )
}
