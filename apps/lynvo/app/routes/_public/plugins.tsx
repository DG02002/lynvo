import { createFileRoute } from "@tanstack/react-router"

import { PluginsPage } from "~/features/site/pages/plugins"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/plugins")({
  head: () =>
    pageHead({
      title: "Plugins | Lynvo",
      description: "Explore Lynvo-managed Plugins for supported Sources.",
      path: "/plugins",
    }),
  component: PluginsPage,
})
