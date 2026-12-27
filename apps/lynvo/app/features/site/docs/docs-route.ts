import { notFound, redirect } from "@tanstack/react-router"

import { loadDocsHeaderParts } from "~/components/header/docs-header-parts"
import { pageHead } from "~/lib/page-head"

import type { DocsPageData } from "./docs-page-loader"
import {
  getDeveloperDocsRedirectSlugForSection,
  getDocumentationPageUrl,
  getDocumentationSection,
} from "./docs-sections"
import type { DocumentationSectionKey } from "./docs-sections"

export const loadDocsRoute = async (
  section: DocumentationSectionKey,
  slug: string | undefined
): Promise<DocsPageData | undefined> => {
  if (!slug) {
    return undefined
  }
  const redirectedSlug = getDeveloperDocsRedirectSlugForSection(section, slug)
  if (redirectedSlug !== undefined) {
    throw redirect({
      href: redirectedSlug ? `/developer/${redirectedSlug}` : "/developer",
      replace: true,
    })
  }
  const loadPage = async () => {
    const { loadDocsPage } = await import("./docs-page-loader")
    return loadDocsPage(section, slug)
  }
  const [page] = await Promise.all([loadPage(), loadDocsHeaderParts()])
  if (!page) {
    throw notFound()
  }
  return page
}

export const docsRouteHead = (
  section: DocumentationSectionKey,
  page: DocsPageData | undefined
) => {
  if (page) {
    return pageHead({
      title: `${page.title} | Lynvo`,
      description: page.description,
      path: getDocumentationPageUrl(section, page.slug),
      type: "article",
    })
  }
  const { label, homeDescription, root } = getDocumentationSection(section)
  return pageHead({
    title: `${label} | Lynvo`,
    description: homeDescription,
    path: root,
  })
}
