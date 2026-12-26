import { Suspense } from "react"

import { docsCatalog } from "../docs/docs-catalog"
import { docsComponents } from "../docs/docs-components"
import { DocsDocumentLayout } from "../docs/docs-document-layout"
import { DocsHome } from "../docs/docs-home"
import type { DocsPageData } from "../docs/docs-page-loader"
import type { DocumentationSectionKey } from "../docs/docs-sections"

const DocsContentLoading = ({
  headings,
}: {
  headings: ReadonlyArray<DocumentationHeading>
}) => (
  <div role="status" aria-label="Loading documentation" className="space-y-8">
    <span className="sr-only">Loading documentation</span>
    <div aria-hidden="true" className="space-y-8">
      {headings.map((heading, index) => (
        <div key={heading.id} className="space-y-4">
          <div
            className={`loading-skeleton-pulse h-6 rounded bg-muted ${heading.level === 3 ? "ml-4 w-2/5" : "w-1/2"}`}
          />
          <div className="loading-skeleton-pulse h-4 rounded bg-muted" />
          <div
            className={`loading-skeleton-pulse h-4 rounded bg-muted ${index % 2 === 0 ? "w-4/5" : "w-3/5"}`}
          />
        </div>
      ))}
    </div>
  </div>
)

export const DocsNotFoundPage = () => (
  <section className="mx-auto flex min-h-[calc(100svh-4rem)] w-full max-w-3xl flex-col items-center justify-center px-4 py-16 text-center">
    <h1 className="text-4xl font-normal text-balance sm:text-6xl">
      This documentation page can’t be found.
    </h1>
  </section>
)

export const DocsPage = ({
  section,
  page,
}: {
  section: DocumentationSectionKey
  page?: DocsPageData
}) => {
  if (!page) {
    return <DocsHome section={section} />
  }
  const context = docsCatalog.resolve(section, page.slug)
  if (!context) {
    return <DocsNotFoundPage />
  }
  const { Content } = context.page
  return (
    <DocsDocumentLayout
      context={context}
      headings={page.headings}
      lastModified={page.lastModified}
    >
      <Suspense fallback={<DocsContentLoading headings={page.headings} />}>
        <Content components={docsComponents} />
      </Suspense>
    </DocsDocumentLayout>
  )
}
