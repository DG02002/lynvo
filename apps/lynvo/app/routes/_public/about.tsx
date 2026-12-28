import { createFileRoute } from "@tanstack/react-router"

import { AboutPage } from "~/features/site/pages/about"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/about")({
  head: () =>
    pageHead({
      title: "About",
      site: "Lynvo",
      description:
        "The story of how a Dolby Vision playback problem on Android TV led Darshan Gangani to build Lynvo.",
      path: "/about",
    }),
  component: AboutPage,
})
