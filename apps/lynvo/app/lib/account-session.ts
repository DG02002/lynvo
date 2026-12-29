import { getIsTvBroAndroidTv } from "~/lib/client-profile"

import { requestSameOrigin } from "./api/client"
import { authPaths } from "./paths"
import { stopRealtime } from "./realtime/client"
import { becomeGuest } from "./session-store"
import { subscribeToTabMessages, tellOtherTabs } from "./tab-channel"
import { showErrorToast } from "./toast-notifications"

const leaveAccount = async (destination: string): Promise<void> => {
  stopRealtime()
  await becomeGuest()
  window.location.replace(destination)
}

export const endSession = async (
  destination: string = authPaths.signIn
): Promise<void> => {
  tellOtherTabs({ type: "signed-out" })
  await leaveAccount(destination)
}

const revokeSession = async (): Promise<void> => {
  const response = await requestSameOrigin("/api/auth/session", {
    method: "DELETE",
  })
  if (!response.ok) {
    throw new Error("Unable to revoke the server session")
  }
}

export const signOut = async (): Promise<void> => {
  try {
    await revokeSession()
    await endSession(getIsTvBroAndroidTv() ? authPaths.signIn : "/")
  } catch {
    showErrorToast({
      title: "Couldn’t sign out",
      description: "Check the connection, then try again.",
    })
  }
}

export const followSignOutInOtherTabs = (): void => {
  subscribeToTabMessages((message) => {
    if (message.type === "signed-out") {
      void leaveAccount(authPaths.signIn)
    }
  })
}
