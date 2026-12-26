import { useState } from "react"
import { useNavigate, useRouteLoaderData } from "react-router"

import { signOut } from "~/lib/session-http"
import { useViewTransition } from "~/lib/use-client-profile"

import { GuestNavActions } from "./guest-nav-actions"
import { LogoutDialog } from "./logout-dialog"
import { UserNavActions } from "./user-nav-actions"

export const HeaderAccountControls = ({
  showSaveAction,
  showUserMenu = true,
}: {
  showSaveAction: boolean
  // Docs pages keep Sign in for guests but drop the signed-in account menu.
  showUserMenu?: boolean
}) => {
  const navigate = useNavigate()
  const data = useRouteLoaderData<{
    user: { email: string; name?: string | null } | null
  }>("root")
  const user = data?.user
  const [remotePlayOpen, setRemotePlayOpen] = useState(false)
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false)
  const viewTransition = useViewTransition()

  const handleLogout = async () => {
    try {
      await signOut()
      await navigate("/", { viewTransition })
    } catch (error) {
      console.error("Sign-out failed:", error)
    }
  }

  if (!user) {
    return <GuestNavActions />
  }

  if (!showUserMenu) {
    return null
  }

  return (
    <>
      <UserNavActions
        name={user.name}
        email={user.email}
        showSaveAction={showSaveAction}
        remotePlayOpen={remotePlayOpen}
        onRemotePlayOpenChange={setRemotePlayOpen}
        onLogoutDialogOpen={() => setLogoutDialogOpen(true)}
      />
      <LogoutDialog
        open={logoutDialogOpen}
        onOpenChange={setLogoutDialogOpen}
        email={user.email}
        onLogout={() => void handleLogout()}
      />
    </>
  )
}
