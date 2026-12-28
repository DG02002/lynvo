import { createFileRoute } from "@tanstack/react-router"

import { PluginsPage } from "~/features/site/pages/plugins"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/plugins")({
  head: () =>
    pageHead({
      title: "Plugins",
      site: "Lynvo",
      description:
        "See the sites Lynvo can read, from Google Drive indexes to direct media links, and how each Plugin finds the video files.",
      path: "/plugins",
    }),
  component: PluginsPage,
})
