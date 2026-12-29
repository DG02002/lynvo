import { AirplayLineIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DialogHeroHeader } from "~/components/dialog-hero-header"
import { Button } from "~/components/ui/button"
import { Dialog, DialogClose, DialogContent } from "~/components/ui/dialog"
import { BACK_DISMISS_PRIORITY, useBackDismiss } from "~/hooks/use-back-dismiss"
import { useExternalStore } from "~/lib/external-store"
import { realtimeStatusStore, refreshReceivers } from "~/lib/realtime/client"
import { remotePlay, useRemotePlay } from "~/lib/remote-play"

import { RemotePlayStatusCard } from "./remote-play-status-card"
import { RemoteSessionList } from "./remote-session-list"

const RemotePlayDevices = () => {
  const { target, receivers, controllers } = useRemotePlay()
  const status = useExternalStore(realtimeStatusStore)

  if (controllers.length > 0) {
    return (
      <RemotePlayStatusCard
        label="Controlled by"
        deviceName={controllers.map(({ name }) => name).join(", ")}
        onDisconnect={remotePlay.releaseControllers}
      />
    )
  }
  if (target) {
    return (
      <RemotePlayStatusCard
        label="Connected to"
        deviceName={target.name}
        onDisconnect={remotePlay.disconnect}
      />
    )
  }
  return (
    <RemoteSessionList
      sessions={receivers}
      loading={status === "connecting"}
      hasError={status === "offline"}
      onSelect={remotePlay.connect}
      onSearchAgain={refreshReceivers}
    />
  )
}

export const RemotePlayDialog = ({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) => {
  const { target, controllers } = useRemotePlay()
  useBackDismiss(open, () => onOpenChange(false), BACK_DISMISS_PRIORITY.dialog)
  const isConnected = target !== null || controllers.length > 0
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-tvbro-scrollable-dialog="full"
        data-remote-play-dialog
        size="hero"
        showCloseButton={false}
        className="grid-rows-[auto_auto_minmax(0,1fr)_auto] overflow-hidden max-h-[calc(100dvh-2rem)]"
      >
        <HugeiconsIcon
          icon={AirplayLineIcon}
          className="mx-auto size-16 text-foreground"
        />
        <DialogHeroHeader
          title="Connect Remote Play"
          description="Open Lynvo in a browser on another device. Keep Lynvo open, then choose that device from the list."
        />
        <div className="flex min-h-0 flex-1 flex-col">
          <RemotePlayDevices />
        </div>
        <DialogClose
          render={
            <Button
              type="button"
              variant="secondary"
              size="lg"
              className="h-13.5 w-full"
            />
          }
        >
          {isConnected ? "Done" : "Cancel"}
        </DialogClose>
      </DialogContent>
    </Dialog>
  )
}
