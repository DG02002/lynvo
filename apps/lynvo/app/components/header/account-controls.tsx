import { lazyRouteComponent } from "@tanstack/react-router"
import { useState } from "react"

import { LazyWhen } from "~/components/lazy-when"
import { signOut } from "~/lib/account-session"
import { useSessionUser } from "~/lib/session-store"

import { UserNavActions } from "./user-nav-actions"

const LogoutDialog = lazyRouteComponent(
  () => import("./logout-dialog"),
  "LogoutDialog"
)

export const HeaderAccountControls = ({
  showSaveAction,
}: {
  showSaveAction: boolean
}) => {
  const user = useSessionUser()
  const [remotePlayOpen, setRemotePlayOpen] = useState(false)
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false)

  if (!user) {
    return null
  }

  return (
    <>
      <UserNavActions
        name={user.displayName}
        email={user.email}
        showSaveAction={showSaveAction}
        remotePlayOpen={remotePlayOpen}
        onRemotePlayOpenChange={setRemotePlayOpen}
        onLogoutDialogOpen={() => setLogoutDialogOpen(true)}
      />
      <LazyWhen part={LogoutDialog} isNeeded={logoutDialogOpen}>
        <LogoutDialog
          open={logoutDialogOpen}
          onOpenChange={setLogoutDialogOpen}
          email={user.email}
          onLogout={() => void signOut()}
        />
      </LazyWhen>
    </>
  )
}
