import { createFileRoute } from "@tanstack/react-router"

import { docsRouteHead, loadDocsRoute } from "~/features/site/docs/docs-route"
import { DocsNotFoundPage, DocsPage } from "~/features/site/pages/docs"

const DocsPageRoute = () => (
  <DocsPage section="developer" page={Route.useLoaderData()} />
)

export const Route = createFileRoute("/_public/developer/$")({
  loader: ({ params }) => loadDocsRoute("developer", params._splat),
  head: ({ loaderData }) => docsRouteHead("developer", loaderData),
  component: DocsPageRoute,
  notFoundComponent: DocsNotFoundPage,
})
