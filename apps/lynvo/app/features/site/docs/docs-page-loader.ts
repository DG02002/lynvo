import { docsCatalog } from "./docs-catalog"
import { getDocumentationContentPath } from "./docs-sections"
import type { DocumentationSectionKey } from "./docs-sections"

interface DocumentationPageDetails {
  readonly headings: ReadonlyArray<DocumentationHeading>
  readonly lastModified?: string
}

const pageDetailModules = import.meta.glob<DocumentationPageDetails>(
  "./**/*.mdx",
  { import: "default", query: "?docs-details" }
)

export interface DocsPageData extends DocumentationPageDetails {
  readonly slug: string
  readonly title: string
  readonly description: string
}

export const loadDocsPage = async (
  section: DocumentationSectionKey,
  slug: string
): Promise<DocsPageData | undefined> => {
  const page = docsCatalog.resolve(section, slug)?.page
  const loadDetails =
    pageDetailModules[getDocumentationContentPath(section, slug)]
  if (!page || !loadDetails) {
    return undefined
  }
  const [{ headings, lastModified }] = await Promise.all([
    loadDetails(),
    page.Content.preload?.(),
  ])
  return {
    slug,
    title: page.title,
    description: page.description,
    headings,
    lastModified,
  }
}
