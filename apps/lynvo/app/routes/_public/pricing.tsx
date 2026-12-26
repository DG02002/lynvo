import { createFileRoute } from "@tanstack/react-router"

import { PricingPage } from "~/features/site/pages/pricing"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/pricing")({
  head: () =>
    pageHead({
      title: "Pricing | Lynvo",
      description:
        "See the current Lynvo plan, included features, storage, saved-link, and Plugin Server limits.",
      path: "/pricing",
    }),
  component: PricingPage,
})
