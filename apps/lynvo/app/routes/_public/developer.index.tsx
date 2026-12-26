import { createFileRoute } from "@tanstack/react-router"

import { docsRouteHead } from "~/features/site/docs/docs-route"
import { DocsPage } from "~/features/site/pages/docs"

const DocsHomeRoute = () => <DocsPage section="developer" />

export const Route = createFileRoute("/_public/developer/")({
  head: () => docsRouteHead("developer", undefined),
  component: DocsHomeRoute,
})
