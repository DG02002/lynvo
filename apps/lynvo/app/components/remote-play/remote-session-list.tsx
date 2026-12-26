import { ComputerIcon, Refresh01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { ReactNode } from "react"

import { Button } from "~/components/ui/button"
import { PRESS_TINT_CLASS } from "~/lib/constants"

import type { RemoteSession } from "./types"

const RemoteSessionSkeletonRow = () => (
  <div
    aria-hidden="true"
    className="flex w-full items-center gap-3 rounded-md px-4 py-3"
  >
    <HugeiconsIcon
      icon={ComputerIcon}
      className="size-5 shrink-0 text-muted-foreground"
    />
    <div className="loading-skeleton-pulse h-4 w-32 rounded-md bg-muted" />
  </div>
)

export const RemoteSessionList = ({
  sessions,
  loading,
  hasError,
  activeSessionId,
  onSelect,
  onSearchAgain,
}: {
  sessions: Array<RemoteSession>
  loading: boolean
  hasError: boolean
  activeSessionId: string | null
  onSelect: (session: RemoteSession) => void
  onSearchAgain: () => void
}) => {
  const visibleSessions = sessions.filter(
    (session) => session.id !== activeSessionId
  )
  let sessionContent: ReactNode
  if (loading && visibleSessions.length === 0 && !hasError) {
    sessionContent = (
      <div className="flex flex-col gap-2 px-4 py-3" role="status">
        <p className="text-sm text-muted-foreground">
          Searching for Remote Play devices…
        </p>
        <RemoteSessionSkeletonRow />
        <RemoteSessionSkeletonRow />
      </div>
    )
  } else if (hasError || visibleSessions.length === 0) {
    sessionContent = (
      <div className="flex flex-col items-center px-4 py-6 text-center">
        <p className="text-sm font-medium">
          {hasError
            ? "Device list couldn’t be loaded"
            : "No Remote Play devices found"}
        </p>
        {hasError && (
          <p className="mt-1 text-xs text-muted-foreground">
            Check the connection, then search again.
          </p>
        )}
        <div className="mt-4 flex justify-center">
          <Button
            variant="outline"
            size="icon"
            onClick={onSearchAgain}
            aria-label="Search again"
            title="Search again"
          >
            <HugeiconsIcon icon={Refresh01Icon} data-icon="inline-start" />
            <span className="sr-only">Search again</span>
          </Button>
        </div>
      </div>
    )
  } else {
    sessionContent = visibleSessions.map((session) => (
      <button
        key={session.id}
        type="button"
        onClick={() => onSelect(session)}
        className={`flex w-full items-center gap-3 rounded-md px-4 py-3 text-left transition-colors hover:bg-accent ${PRESS_TINT_CLASS} hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring`}
      >
        <HugeiconsIcon
          icon={ComputerIcon}
          className="size-5 shrink-0 text-foreground"
        />
        <div className="flex-1 overflow-hidden">
          <p className="text-sm font-medium leading-none truncate block">
            {session.deviceName || "Unnamed device"}
          </p>
        </div>
      </button>
    ))
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
      <div className="flex flex-col gap-2">{sessionContent}</div>
    </div>
  )
}
