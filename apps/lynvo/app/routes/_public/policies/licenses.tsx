import { createFileRoute } from "@tanstack/react-router"

import { LicensesContent } from "~/features/site/content/licenses-content"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/policies/licenses")({
  head: () =>
    pageHead({
      title: "Open-source licenses",
      site: "Lynvo",
      description:
        "Lynvo software licenses, TMDB attribution, and third-party content notices.",
      path: "/policies/licenses",
    }),
  component: LicensesContent,
})
