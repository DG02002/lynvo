import { createFileRoute } from "@tanstack/react-router"

import { requireGuest } from "~/features/auth/guest-gate"
import { SignInWithAnotherDevicePage } from "~/features/auth/pages/sign-in-with-another-device"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_auth/auth/sign-in-with-another-device")(
  {
    beforeLoad: requireGuest,
    head: () =>
      pageHead({
        title: "Sign in on this device",
        site: "Lynvo",
        description: "Scan a QR code to sign in to Lynvo from another device.",
      }),
    component: SignInWithAnotherDevicePage,
  }
)
