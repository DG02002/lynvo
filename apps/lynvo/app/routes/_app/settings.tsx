import { createFileRoute } from "@tanstack/react-router"

import { SettingsLayout } from "~/features/site/settings/settings-page-layout"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_app/settings")({
  head: () =>
    pageHead({
      title: "Settings",
      site: "Lynvo",
      description: "Manage your Lynvo account, sources, and playback settings.",
    }),
  component: SettingsLayout,
})
