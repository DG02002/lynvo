import { createFileRoute } from "@tanstack/react-router"

import { loadDocsHeaderParts } from "~/components/header/docs-header-parts"
import { docsRouteHead } from "~/features/site/docs/docs-route"
import { DocsPage } from "~/features/site/pages/docs"

const DocsHomeRoute = () => <DocsPage section="developer" />

export const Route = createFileRoute("/_public/developer/")({
  loader: loadDocsHeaderParts,
  head: () => docsRouteHead("developer", undefined),
  component: DocsHomeRoute,
})
