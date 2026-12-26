import { createMemoryHistory, RouterProvider } from "@tanstack/react-router"
import { prerender } from "react-dom/static"

import { allChangelogGroups } from "./features/site/content/changelog-releases"
import { docsCatalog } from "./features/site/docs/docs-catalog"
import { getDocumentationContentPath } from "./features/site/docs/docs-sections"
import {
  listDocumentationMarkdown,
  listDocumentationPages,
} from "./features/site/docs/docs-source"
import { PRODUCTION_ORIGIN } from "./lib/page-head"
import { createAppRouter } from "./router"

const MARKETING_PATHS = [
  "/",
  "/about",
  "/pricing",
  "/plugins",
  "/help-center",
  "/changelog",
  "/docs",
  "/developer",
  "/policies/privacy-policy",
  "/policies/terms-of-use",
  "/policies/usage-policy",
  "/policies/cookie-policy",
  "/policies/licenses",
]

const NOT_FOUND_PATH = "/page-that-does-not-exist"

const shellPaths: ReadonlyArray<string> = [
  "/save",
  "/settings",
  "/auth/log-in",
  "/auth/sign-in-with-another-device",
  "/auth/device",
  "/auth/logout",
]

const documentationPages = listDocumentationPages()

const publicPaths: ReadonlyArray<string> = [
  ...new Set([
    ...MARKETING_PATHS,
    ...allChangelogGroups.map((group) => `/changelog/${group.slug}`),
    ...documentationPages.map((page) => page.url),
  ]),
]

const markdownFiles = listDocumentationMarkdown()

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${publicPaths
  .map((path) => `  <url><loc>${PRODUCTION_ORIGIN}${path}</loc></url>`)
  .join("\n")}
</urlset>
`

const llmsText = `# Lynvo

> Save supported links from any browser and open them in an Android player.

## Documentation

${documentationPages
  .map(
    ({ title, markdownUrl, description }) =>
      `- [${title}](${PRODUCTION_ORIGIN}${markdownUrl}): ${description}`
  )
  .join("\n")}
`

const findDocumentModules = (path: string): ReadonlyArray<string> => {
  const section = docsCatalog.sections.find(({ root }) =>
    path.startsWith(`${root}/`)
  )
  return section
    ? [
        `app/features/site/docs/${getDocumentationContentPath(
          section.key,
          path.slice(section.root.length + 1)
        ).slice(2)}`,
      ]
    : []
}

export interface RenderedPage {
  readonly markup: string
  readonly routeIds: ReadonlyArray<string>
  readonly modules: ReadonlyArray<string>
  readonly isFound: boolean
}

const renderPage = async (path: string): Promise<RenderedPage> => {
  const router = createAppRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  await router.load()
  const { prelude } = await prerender(<RouterProvider router={router} />, {
    progressiveChunkSize: Number.POSITIVE_INFINITY,
    onError: (error) => {
      throw error
    },
  })
  return {
    markup: await new Response(prelude).text(),
    routeIds: router.state.matches.map((match) => match.routeId),
    modules: findDocumentModules(path),
    isFound: router.state.matches.every(
      (match) => match.status === "success" && !match._notFound
    ),
  }
}

export const entry = {
  llmsText,
  markdownFiles,
  notFoundPath: NOT_FOUND_PATH,
  publicPaths,
  renderPage,
  shellPaths,
  sitemapXml,
}

export type PrerenderEntry = typeof entry
