import { createFileRoute } from "@tanstack/react-router"
import { useEffect } from "react"

import { endSession, signOut } from "~/lib/account-session"
import { pageHead } from "~/lib/page-head"

const LogoutPage = () => {
  useEffect(() => {
    void signOut()
      .catch((error: unknown) => console.error("Sign-out failed", error))
      .finally(() => endSession("/"))
  }, [])

  return null
}

export const Route = createFileRoute("/_auth/auth/logout")({
  head: () => pageHead({ title: "Sign out | Lynvo" }),
  component: LogoutPage,
})
