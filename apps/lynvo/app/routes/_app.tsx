import { createFileRoute, redirect } from "@tanstack/react-router"

import { AppLayout } from "~/features/app/app-layout"
import { AppUnavailablePage } from "~/features/app/app-unavailable-page"
import { authPaths } from "~/lib/paths"
import { ensureSession } from "~/lib/session-store"

const SHARED_LINK_HASH_PREFIX = "share="

export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ location }) => {
    if (import.meta.env.SSR) {
      return
    }
    const session = await ensureSession()
    if (session.status !== "member") {
      throw redirect(
        location.hash.startsWith(SHARED_LINK_HASH_PREFIX)
          ? { href: `${authPaths.signIn}#${location.hash}`, replace: true }
          : {
              href: `${authPaths.signIn}?redirect=${encodeURIComponent(location.href)}`,
              replace: true,
            }
      )
    }
    const { startAppRuntime } = await import("~/app-runtime")
    void startAppRuntime()
  },
  component: AppLayout,
  errorComponent: AppUnavailablePage,
})
