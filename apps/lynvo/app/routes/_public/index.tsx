import { createFileRoute } from "@tanstack/react-router"

import { HomePage } from "~/features/site/pages/home"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/")({
  head: () =>
    pageHead({
      title: "Lynvo: save video links and play them on Android TV",
      description:
        "Save video links in any browser, then open them in VLC, Just Player, mpv, or MX Player on Android TV, phones, and tablets. Free to use.",
      path: "/",
    }),
  component: HomePage,
})
