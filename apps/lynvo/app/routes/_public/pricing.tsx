import { createFileRoute } from "@tanstack/react-router"

import { PricingPage } from "~/features/site/pages/pricing"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/pricing")({
  head: () =>
    pageHead({
      title: "Pricing",
      site: "Lynvo",
      description:
        "Lynvo is free. See what the Free plan includes: storage, how long saved links are kept, and Plugin Server limits.",
      path: "/pricing",
    }),
  component: PricingPage,
})
