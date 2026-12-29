import { Logout05Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"
import { useBackDismiss } from "~/hooks/use-back-dismiss"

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
  useBackDismiss(open, () => onOpenChange(false), 30)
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
