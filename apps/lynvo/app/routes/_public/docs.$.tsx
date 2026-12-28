import { createFileRoute } from "@tanstack/react-router"

import { docsRouteHead, loadDocsRoute } from "~/features/site/docs/docs-route"
import { DocsNotFoundPage, DocsPage } from "~/features/site/pages/docs"

const DocsPageRoute = () => (
  <DocsPage section="user" page={Route.useLoaderData()} />
)

export const Route = createFileRoute("/_public/docs/$")({
  loader: ({ params }) => loadDocsRoute("user", params._splat),
  head: ({ loaderData }) => docsRouteHead("user", loaderData),
  component: DocsPageRoute,
  notFoundComponent: DocsNotFoundPage,
})
