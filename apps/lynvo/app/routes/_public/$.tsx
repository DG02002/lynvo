import { createFileRoute } from "@tanstack/react-router"

import { NotFoundPage } from "~/features/site/pages/not-found"
import { pageHead } from "~/lib/page-head"

export const Route = createFileRoute("/_public/$")({
  head: () => pageHead({ title: "Page not found", site: "Lynvo" }),
  component: NotFoundPage,
})
