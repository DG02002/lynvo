import { Bookmark01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { lazyRouteComponent } from "@tanstack/react-router"

import { Link } from "~/components/app-link"
import { LazyWhen } from "~/components/lazy-when"
import { buttonVariants } from "~/components/ui/button"
import { getLinkPreload } from "~/lib/prefers-less-data"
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
  return (
    <>
      {showSaveAction && <SavedLibraryLink />}

      <LazyWhen part={RemotePlayDialog} isNeeded={remotePlayOpen}>
        <RemotePlayDialog
          open={remotePlayOpen}
          onOpenChange={onRemotePlayOpenChange}
        />
      </LazyWhen>

      <UserMenu
        name={name}
        email={email}
        onRemotePlay={() => onRemotePlayOpenChange(true)}
        onLogout={onLogoutDialogOpen}
      />
    </>
  )
}
