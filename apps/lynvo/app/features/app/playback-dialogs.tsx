import { lazyRouteComponent } from "@tanstack/react-router"
import { useEffect, useState } from "react"

import { LazyWhen } from "~/components/lazy-when"
import { BACK_DISMISS_PRIORITY, useBackDismiss } from "~/hooks/use-back-dismiss"
import { OPENED_CONFIRMATION_EVENT } from "~/lib/opened-confirmation-events"
import { subscribeToPlayerLaunchErrors } from "~/lib/player-launch-events"
import type { PlayerLaunchErrorDetail } from "~/lib/player-launch-events"

const OpenedConfirmationDialog = lazyRouteComponent(
  () => import("~/components/opened-confirmation-dialog")
)
const PlayerLaunchErrorDialog = lazyRouteComponent(
  () => import("~/components/player-launch-error-dialog")
)

const useOpenedConfirmation = () => {
  const [confirmation, setConfirmation] =
    useState<OpenedConfirmationDetail | null>(null)
  useEffect(() => {
    const show = (event: CustomEvent<OpenedConfirmationDetail>) =>
      setConfirmation(event.detail)
    window.addEventListener(OPENED_CONFIRMATION_EVENT, show)
    return () => window.removeEventListener(OPENED_CONFIRMATION_EVENT, show)
  }, [])
  return { confirmation, close: () => setConfirmation(null) }
}

const usePlayerLaunchError = () => {
  const [error, setError] = useState<PlayerLaunchErrorDetail | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  useEffect(
    () =>
      subscribeToPlayerLaunchErrors((detail) => {
        setError(detail)
        setIsOpen(true)
      }),
    []
  )
  return { error, isOpen, close: () => setIsOpen(false) }
}

export const PlaybackDialogs = () => {
  const opened = useOpenedConfirmation()
  useBackDismiss(
    opened.confirmation !== null,
    opened.close,
    BACK_DISMISS_PRIORITY.dialog
  )
  const failure = usePlayerLaunchError()
  useBackDismiss(failure.isOpen, failure.close, BACK_DISMISS_PRIORITY.dialog)
  return (
    <>
      <LazyWhen
        part={OpenedConfirmationDialog}
        isNeeded={opened.confirmation !== null}
      >
        <OpenedConfirmationDialog
          confirmation={opened.confirmation}
          onClose={opened.close}
        />
      </LazyWhen>
      <LazyWhen part={PlayerLaunchErrorDialog} isNeeded={failure.isOpen}>
        <PlayerLaunchErrorDialog
          error={failure.error}
          isOpen={failure.isOpen}
          onClose={failure.close}
        />
      </LazyWhen>
    </>
  )
}
