import { useRef } from "react"
import type { ReactNode } from "react"

import { AlertDialogHeroHeader } from "~/components/dialog-hero-header"
import { Spinner } from "~/components/spinner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
} from "~/components/ui/alert-dialog"
import type { Button } from "~/components/ui/button"

interface ConfirmationAlertDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description: ReactNode
  media?: ReactNode
  /** Extra content, such as form fields, between the text and the actions. */
  children?: ReactNode
  confirmLabel: ReactNode
  onConfirm: () => void
  confirmForm?: string
  cancelLabel?: ReactNode | null
  confirmVariant?: React.ComponentProps<typeof Button>["variant"]
  disabled?: boolean
  pending?: boolean
}

export function ConfirmationAlertDialog({
  open,
  onOpenChange,
  title,
  description,
  media,
  children,
  confirmLabel,
  onConfirm,
  confirmForm,
  cancelLabel = "Cancel",
  confirmVariant = "default",
  disabled = false,
  pending = false,
}: ConfirmationAlertDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent initialFocus={cancelRef} size="hero">
        {media}
        <AlertDialogHeroHeader title={title} description={description} />
        {children}
        <div className="mt-4 flex w-full flex-col gap-3">
          <AlertDialogAction
            type={confirmForm ? "submit" : "button"}
            form={confirmForm}
            size="lg"
            className="h-13.5 w-full"
            variant={confirmVariant}
            disabled={disabled || pending}
            onClick={confirmForm ? undefined : onConfirm}
          >
            {pending && <Spinner data-icon="inline-start" aria-hidden="true" />}
            {confirmLabel}
          </AlertDialogAction>
          {cancelLabel !== null && (
            <AlertDialogCancel
              ref={cancelRef}
              size="lg"
              className="h-13.5 w-full"
              disabled={pending}
            >
              {cancelLabel}
            </AlertDialogCancel>
          )}
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
}
