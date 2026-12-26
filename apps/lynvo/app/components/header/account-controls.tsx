import { lazy, useState } from "react"

import { LazyWhen } from "~/components/lazy-when"
import { endSession, signOut } from "~/lib/account-session"
import { useSessionUser } from "~/lib/session-store"
import { showErrorToast } from "~/lib/toast-notifications"

import { UserNavActions } from "./user-nav-actions"

const LogoutDialog = lazy(() =>
  import("./logout-dialog").then((module) => ({
    default: module.LogoutDialog,
  }))
)

const handleLogout = async () => {
  try {
    await signOut()
    endSession("/")
  } catch {
    showErrorToast({
      title: "Couldn’t sign out",
      description: "Check the connection, then try again.",
    })
  }
}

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
      <LazyWhen isNeeded={logoutDialogOpen}>
        <LogoutDialog
          open={logoutDialogOpen}
          onOpenChange={setLogoutDialogOpen}
          email={user.email}
          onLogout={() => void handleLogout()}
        />
      </LazyWhen>
    </>
  )
}
