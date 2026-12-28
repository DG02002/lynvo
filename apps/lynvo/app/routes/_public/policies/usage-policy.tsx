import { createFileRoute } from "@tanstack/react-router"

import { UsagePolicyContent } from "~/features/site/content/usage-policy-content"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/policies/usage-policy")({
  head: () =>
    pageHead({
      title: "Usage policy",
      site: "Lynvo",
      description:
        "Rules for links, content, Custom Plugin Servers, credentials, storage, and request allowances.",
      path: "/policies/usage-policy",
    }),
  component: UsagePolicyContent,
})
