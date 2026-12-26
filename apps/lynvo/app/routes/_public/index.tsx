import { createFileRoute } from "@tanstack/react-router"

import { HomePage } from "~/features/site/pages/home"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/")({
  head: () =>
    pageHead({
      title: "Lynvo | Save links. Open them in Android players.",
      description:
        "Use Lynvo in any browser to save links to your Library and open them in Just (Video) Player, VLC for Android, mpv, or MX Player on Android TV, Android phones, and Android tablets.",
      path: "/",
    }),
  component: HomePage,
})
