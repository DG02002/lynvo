import { createFileRoute } from "@tanstack/react-router"

import { HelpCenterPage } from "~/features/site/pages/help-center"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/help-center")({
  head: () =>
    pageHead({
      title: "Help center",
      site: "Lynvo",
      description:
        "Get help with Lynvo: message support privately on Telegram, or report bugs and request features on GitHub.",
      path: "/help-center",
    }),
  component: HelpCenterPage,
})
