import { createFileRoute } from "@tanstack/react-router"

import { TermsOfUseContent } from "~/features/site/content/terms-of-use-content"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/policies/terms-of-use")({
  head: () =>
    pageHead({
      title: "Terms of use",
      site: "Lynvo",
      description:
        "Rules for using Lynvo accounts, saved links, Plugins, Custom Plugin Servers, Remote Play, and supported Android players.",
      path: "/policies/terms-of-use",
    }),
  component: TermsOfUseContent,
})
