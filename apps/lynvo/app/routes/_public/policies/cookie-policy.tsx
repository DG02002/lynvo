import { createFileRoute } from "@tanstack/react-router"

import { CookiePolicyContent } from "~/features/site/content/cookie-policy-content"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/policies/cookie-policy")({
  head: () =>
    pageHead({
      title: "Cookie policy",
      site: "Lynvo",
      description:
        "How Lynvo uses cookies and browser storage for sign-in, security, appearance, player defaults, and connected devices.",
      path: "/policies/cookie-policy",
    }),
  component: CookiePolicyContent,
})
