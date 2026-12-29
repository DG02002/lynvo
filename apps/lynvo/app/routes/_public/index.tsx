import { redirect, createFileRoute } from "@tanstack/react-router"

import { HomePage } from "~/features/site/pages/home"
import { getIsTvBroAndroidTv } from "~/lib/client-profile"
import { pageHead } from "~/lib/page-head"
import { getSessionUser } from "~/lib/session-store"
import { hasSignedInHint } from "~/lib/signed-in-hint"

export const Route = createFileRoute("/_public/")({
  beforeLoad: () => {
    if (globalThis.window !== undefined && getIsTvBroAndroidTv()) {
      throw redirect({
        to: hasSignedInHint() || getSessionUser() ? "/save" : "/auth/log-in",
        replace: true,
      })
    }
  },
  head: () =>
    pageHead({
      title: "Lynvo: save video links and play them on Android TV",
      description:
        "Save video links in any browser, then open them in VLC, Just Player, mpv, or MX Player on Android TV, phones, and tablets. Free to use.",
      path: "/",
    }),
  component: HomePage,
})
