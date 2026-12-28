import { createFileRoute, redirect } from "@tanstack/react-router"

import { DeviceApproval } from "~/components/auth/device-approval"
import { pageHead } from "~/lib/page-head"
import { authPaths } from "~/lib/paths"
import { ensureSession } from "~/lib/session-store"

export const Route = createFileRoute("/_auth/auth/device")({
  beforeLoad: async ({ location }) => {
    if (import.meta.env.SSR) {
      return
    }
    const session = await ensureSession()
    if (session.status !== "member") {
      throw redirect({
        href: `${authPaths.signIn}?redirect=${encodeURIComponent(location.href)}`,
        replace: true,
      })
    }
  },
  head: () => pageHead({ title: "Approve sign-in", site: "Lynvo" }),
  component: DeviceApproval,
})
