import { createFileRoute, redirect } from "@tanstack/react-router"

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
  beforeLoad: ({ params: { slug }, search }) => {
    if (slug && search.type) {
      const suffix = search.type === "plugin-server" ? "-plugin-server" : ""
      throw redirect({ href: `/changelog/${slug}${suffix}`, replace: true })
    }
  },
  loader: async ({ params }) => {
    if (!params.slug) {
      return undefined
    }
    const { findChangelogPost } =
      await import("~/features/site/content/changelog-releases")
    const post = findChangelogPost(params.slug)
    return post
      ? {
          title: post.title,
          description: post.description,
          date: post.dateTime,
        }
      : undefined
  },
  head: ({ params, loaderData }) => {
    if (!params.slug) {
      return pageHead({
        title: "Changelog",
        site: "Lynvo",
        description:
          "See what is new in Lynvo: features, fixes, and changes to the Plugin Server protocol, newest first.",
        path: "/changelog",
      })
    }
    return loaderData
      ? pageHead({
          title: loaderData.title,
          site: "Lynvo Changelog",
          description: loaderData.description,
          path: `/changelog/${params.slug}`,
          publishedOn: loaderData.date,
          type: "article",
        })
      : pageHead({ title: "Changelog post not found", site: "Lynvo" })
  },
  component: ChangelogRoute,
})
