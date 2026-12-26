import { createFileRoute } from "@tanstack/react-router"

import { ChangelogPage } from "~/features/site/pages/changelog"
import { pageHead } from "~/lib/page-head"

const ChangelogRoute = () => {
  const { slug } = Route.useParams()
  const { type } = Route.useSearch()
  return <ChangelogPage slug={slug} type={type} />
}

export const Route = createFileRoute("/_public/changelog/{-$slug}")({
  validateSearch: (search): { type?: string } =>
    typeof search.type === "string" ? { type: search.type } : {},
  loader: async ({ params }) => {
    if (!params.slug) {
      return undefined
    }
    const { getChangelogPostSummary } =
      await import("~/features/site/content/changelog-releases")
    return getChangelogPostSummary(params.slug)
  },
  head: ({ params, loaderData }) => {
    if (!params.slug) {
      return pageHead({
        title: "Changelog | Lynvo",
        description: "What changed in Lynvo, newest first.",
        path: "/changelog",
      })
    }
    return loaderData
      ? pageHead({
          title: `${loaderData.title} | Lynvo Changelog`,
          description: loaderData.description,
          path: `/changelog/${params.slug}`,
          type: "article",
        })
      : pageHead({ title: "Changelog post not found | Lynvo" })
  },
  component: ChangelogRoute,
})
