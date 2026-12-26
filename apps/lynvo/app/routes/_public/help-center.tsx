import { createFileRoute } from "@tanstack/react-router"

import { HelpCenterPage } from "~/features/site/pages/help-center"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/help-center")({
  head: () =>
    pageHead({
      title: "Help center | Lynvo",
      description:
        "Contact Lynvo privately on Telegram or report bugs and request features through GitHub Issues.",
      path: "/help-center",
    }),
  component: HelpCenterPage,
})
