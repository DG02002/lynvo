import { createFileRoute } from "@tanstack/react-router"

import { authCopy } from "~/features/auth/auth.copy"
import { requireGuest } from "~/features/auth/guest-gate"
import { LogInPage } from "~/features/auth/pages/log-in"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_auth/auth/log-in")({
  beforeLoad: requireGuest,
  head: () =>
    pageHead({
      title: authCopy.signin.metaTitle,
      site: "Lynvo",
      description: authCopy.signin.metaDescription,
    }),
  component: LogInPage,
})
