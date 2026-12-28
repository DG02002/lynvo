import { createFileRoute } from "@tanstack/react-router"

import { PrivacyPolicyContent } from "~/features/site/content/privacy-policy-content"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/policies/privacy-policy")({
  head: () =>
    pageHead({
      title: "Privacy policy",
      site: "Lynvo",
      description:
        "How Lynvo collects, uses, shares, and deletes account data, saved links, sessions, and Plugin information.",
      path: "/policies/privacy-policy",
    }),
  component: PrivacyPolicyContent,
})
