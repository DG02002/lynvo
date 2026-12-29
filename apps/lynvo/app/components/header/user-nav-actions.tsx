import {
  AirplayLineIcon,
  Bookmark01Icon,
  Logout05Icon,
  Settings01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { lazyRouteComponent } from "@tanstack/react-router"

import { Link } from "~/components/app-link"
import { LazyWhen } from "~/components/lazy-when"
import { Button, buttonVariants } from "~/components/ui/button"
import { sitePaths } from "~/lib/paths"
import { getLinkPreload } from "~/lib/prefers-less-data"
import { useIsTvBroAndroidTv } from "~/lib/use-client-profile"
import { cn } from "~/lib/utils"

import { UserMenu } from "./user-menu"

const RemotePlayDialog = lazyRouteComponent(
  () => import("~/components/remote-play/remote-play-dialog"),
  "RemotePlayDialog"
)

const SavedLibraryLink = () => (
  <Link
    to="/save"
    preload={getLinkPreload()}
    aria-label="Save"
    className={cn(
      buttonVariants({ variant: "ghost" }),
      "gap-2 px-2 sm:px-4 text-foreground rounded-full"
    )}
  >
    <HugeiconsIcon icon={Bookmark01Icon} className="size-4" strokeWidth={2} />
    <span className="hidden text-base font-normal sm:inline">Save</span>
  </Link>
)

export const UserNavActions = ({
  name,
  email,
  showSaveAction,
  remotePlayOpen,
  onRemotePlayOpenChange,
  onLogoutDialogOpen,
}: {
  name?: string | null
  email: string
  showSaveAction: boolean
  remotePlayOpen: boolean
  onRemotePlayOpenChange: (open: boolean) => void
  onLogoutDialogOpen: () => void
}) => {
  const showTvActions = useIsTvBroAndroidTv()
  return (
    <>
      {showSaveAction && !showTvActions && <SavedLibraryLink />}

      <LazyWhen part={RemotePlayDialog} isNeeded={remotePlayOpen}>
        <RemotePlayDialog
          open={remotePlayOpen}
          onOpenChange={onRemotePlayOpenChange}
        />
      </LazyWhen>

      {showTvActions ? (
        <nav
          aria-label={showSaveAction ? "Settings actions" : "Library actions"}
          data-tv-actions
          className="flex items-center gap-2"
        >
          {showSaveAction && <SavedLibraryLink />}
          <Button
            variant="ghost"
            size="adaptive"
            aria-label="Remote Play"
            onClick={() => onRemotePlayOpenChange(true)}
          >
            <HugeiconsIcon icon={AirplayLineIcon} strokeWidth={2} />
            <span className="hidden text-base font-normal sm:inline">
              Remote Play
            </span>
          </Button>
          {!showSaveAction && (
            <Link
              to={sitePaths.settings}
              aria-label="Settings"
              className={buttonVariants({ variant: "ghost", size: "adaptive" })}
            >
              <HugeiconsIcon icon={Settings01Icon} strokeWidth={2} />
              <span className="hidden text-base font-normal sm:inline">
                Settings
              </span>
            </Link>
          )}
          <Button
            variant="ghost"
            size="adaptive"
            aria-label="Sign out"
            onClick={onLogoutDialogOpen}
          >
            <HugeiconsIcon icon={Logout05Icon} strokeWidth={2} />
            <span className="hidden text-base font-normal sm:inline">
              Sign out
            </span>
          </Button>
        </nav>
      ) : (
        <UserMenu
          name={name}
          email={email}
          onRemotePlay={() => onRemotePlayOpenChange(true)}
          onLogout={onLogoutDialogOpen}
        />
      )}
    </>
  )
}
