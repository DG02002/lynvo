import { requestSameOrigin } from "./api/client"
import { authPaths } from "./paths"
import { stopRealtime } from "./realtime/client"
import { becomeGuest } from "./session-store"
import { subscribeToTabMessages, tellOtherTabs } from "./tab-channel"

const leaveAccount = (destination: string): void => {
  stopRealtime()
  becomeGuest()
  window.location.replace(destination)
}

export const endSession = (destination: string = authPaths.signIn): void => {
  tellOtherTabs({ type: "signed-out" })
  leaveAccount(destination)
}

export const signOut = async (): Promise<void> => {
  const response = await requestSameOrigin("/api/auth/session", {
    method: "DELETE",
  })
  if (!response.ok) {
    throw new Error("Unable to revoke the server session")
  }
}

export const followSignOutInOtherTabs = (): void => {
  subscribeToTabMessages((message) => {
    if (message.type === "signed-out") {
      leaveAccount(authPaths.signIn)
    }
  })
}
