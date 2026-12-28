import { ModernTvIcon, SmartPhone02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { IconSvgElement } from "@hugeicons/react"
import { useState } from "react"

import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"
import { Spinner } from "~/components/spinner"
import { Badge } from "~/components/ui/badge"
import { Button } from "~/components/ui/button"

import { settingsCopy } from "./settings-copy"
import { sessionsResource } from "./settings-data"
import { SettingsList, SettingsRow } from "./settings-layout"
import { SettingsLoadState } from "./settings-load-state"

const LaptopMinimalIcon = [
  [
    "rect",
    {
      width: "18",
      height: "12",
      x: "3",
      y: "4",
      rx: "2",
      stroke: "currentColor",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      strokeWidth: "1.5",
      key: "0",
    },
  ],
  [
    "path",
    {
      d: "M2 20h20",
      stroke: "currentColor",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      strokeWidth: "1.5",
      key: "1",
    },
  ],
] as const satisfies IconSvgElement

export interface UserSession {
  id: string
  deviceName: string
  lastActiveAt: number
  isCurrent?: boolean
}

interface ActiveSessionsViewProps {
  sessions: ReadonlyArray<UserSession> | undefined
  busy: string | null
  onRevokeSession: (sessionId: string) => Promise<void>
  onRevokeAllSessions: () => void
}

const getSessionClientName = (deviceName: string) =>
  deviceName.toLowerCase().includes("android")
    ? "Lynvo on Android"
    : "Lynvo Web"

const getSessionDeviceIcon = (deviceName: string): IconSvgElement => {
  if (/android tv|tv bro/i.test(deviceName)) {
    return ModernTvIcon
  }
  if (/iphone|ipad|android|pixel|phone/i.test(deviceName)) {
    return SmartPhone02Icon
  }
  return LaptopMinimalIcon
}

const getSessionDeviceName = (deviceName: string) =>
  deviceName.trim() || "Unnamed device"

const formatSessionDate = (lastActiveAt: number) =>
  new Date(lastActiveAt)
    .toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    .replace(",", " at")

const orderSessions = (sessions: ReadonlyArray<UserSession>) =>
  sessions.toSorted(
    (left, right) =>
      Number(Boolean(right.isCurrent)) - Number(Boolean(left.isCurrent)) ||
      right.lastActiveAt - left.lastActiveAt
  )

export const ActiveSessionsView = ({
  sessions,
  busy,
  onRevokeSession,
  onRevokeAllSessions,
}: ActiveSessionsViewProps) => {
  const [sessionToRevoke, setSessionToRevoke] = useState<{
    sessionId: string
    deviceName: string
  } | null>(null)
  const [revokeDialogOpen, setRevokeDialogOpen] = useState(false)
  const [isRevoking, setIsRevoking] = useState(false)

  const handleConfirmRevoke = async () => {
    if (!sessionToRevoke) {
      return
    }

    setIsRevoking(true)
    try {
      await onRevokeSession(sessionToRevoke.sessionId)
      setRevokeDialogOpen(false)
    } catch {
      return
    } finally {
      setIsRevoking(false)
    }
  }

  return (
    <div className="flex flex-col gap-6 py-4">
      <SettingsList className="divide-y-0 border-y-0">
        <SettingsLoadState
          resource={sessionsResource}
          loadingLabel="Loading sessions"
          failure="Your sessions couldn’t be loaded. Check the connection, then try again."
        />
        {orderSessions(sessions ?? []).map((session) => {
          const DeviceIcon = getSessionDeviceIcon(session.deviceName)
          const clientName = getSessionClientName(session.deviceName)

          return (
            <SettingsRow key={session.id} className="gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <HugeiconsIcon
                  icon={DeviceIcon}
                  className="mt-1 size-6 shrink-0 text-foreground"
                />
                <div className="min-w-0 flex flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm truncate">
                      {getSessionDeviceName(session.deviceName)}
                    </span>
                    {session.isCurrent && (
                      <Badge variant="tag">Current session</Badge>
                    )}
                  </div>
                  <span className="text-sm text-muted-foreground">
                    {clientName}
                  </span>
                  <span className="text-xs text-muted-foreground/80">
                    {formatSessionDate(session.lastActiveAt)}
                  </span>
                </div>
              </div>
              {!session.isCurrent && (
                <Button
                  variant="outline-quiet"
                  className="shrink-0"
                  onClick={() => {
                    setSessionToRevoke({
                      sessionId: session.id,
                      deviceName: getSessionDeviceName(session.deviceName),
                    })
                    setRevokeDialogOpen(true)
                  }}
                >
                  Sign out
                </Button>
              )}
            </SettingsRow>
          )
        })}
      </SettingsList>

      <div className="mt-6 flex flex-col gap-4 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1 pr-4">
          <h3 className="font-normal text-foreground text-sm">
            Sign out of all sessions
          </h3>
          <p className="text-sm text-muted-foreground leading-snug">
            End every active session, including this one.{" "}
            {settingsCopy.sessions.terminationDelay}
          </p>
        </div>
        <Button
          variant="destructive-outline"
          className="shrink-0 self-start sm:self-center"
          onClick={onRevokeAllSessions}
          disabled={busy === "revokeAll"}
        >
          {busy === "revokeAll" && (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          )}
          Sign out of all sessions
        </Button>
      </div>

      <ConfirmationAlertDialog
        open={revokeDialogOpen}
        onOpenChange={(open) => {
          if (!isRevoking) {
            setRevokeDialogOpen(open)
          }
        }}
        title="Sign out this session?"
        description={
          <>
            This logs <strong>{sessionToRevoke?.deviceName}</strong> out of
            Lynvo.
          </>
        }
        confirmLabel="Sign out"
        confirmVariant="destructive"
        pending={isRevoking}
        onConfirm={() => void handleConfirmRevoke()}
      />
    </div>
  )
}
