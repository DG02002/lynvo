import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"
import { PluginIcon } from "~/components/plugin-icon"
import type { PlayerLaunchErrorDetail } from "~/lib/player-launch-events"
import { openInAnyPlayer } from "~/lib/player-utils"

interface PlayerLaunchErrorDialogProps {
  readonly error: PlayerLaunchErrorDetail | null
  readonly isOpen: boolean
  readonly onClose: () => void
}

const PlayerLaunchErrorDialog = ({
  error,
  isOpen,
  onClose,
}: PlayerLaunchErrorDialogProps) => {
  const media = error?.media

  return (
    <ConfirmationAlertDialog
      open={isOpen}
      onOpenChange={(open) => !open && onClose()}
      media={
        <PluginIcon
          iconUrl={error?.playerIconUrl}
          className="mx-auto size-16"
        />
      }
      title={<>Couldn’t open {error?.playerName}</>}
      description="Make sure the player is installed on your Android device, then try again."
      confirmLabel={media ? "Choose another app" : "Close"}
      cancelLabel={media ? "Close" : null}
      onConfirm={() => {
        onClose()
        if (media) {
          openInAnyPlayer(media)
        }
      }}
    />
  )
}

export default PlayerLaunchErrorDialog
