import { text } from "@dg02002/lynvo-plugin-server-protocol/decoder"

import { docsCatalog } from "./docs-catalog"
import { getDocumentationHeadings } from "./docs-heading"
import { getDocumentationImageExtension } from "./docs-image-assets"
import { cleanDocumentationMarkdown } from "./docs-markdown"
import { getDocumentationContentPath } from "./docs-sections"
import type { DocumentationSectionKey } from "./docs-sections"

const rawContentModules = import.meta.glob<string>("./**/*.mdx", {
  eager: true,
  import: "default",
  query: "?docs-raw",
})
const SCREENSHOT_NAME = /<DocsScreenshot\s+name="([^"]+)"/g

const getDocumentationPageKey = (
  section: DocumentationSectionKey,
  slug: string
) => `${section}/${slug}`

const getRawContent = (path: string) => {
  const rawContent = rawContentModules[path]
  const content = text.decode(rawContent)
  if (!content.ok) {
    const contentKind = Object.prototype.toString.call(rawContent)
    throw new Error(
      `Documentation source could not be read: ${path} [${contentKind}]`
    )
  }

  return content.success
}

export const findDocumentationScreenshot = (
  section: DocumentationSectionKey,
  slug: string
): string | undefined =>
  getRawContent(getDocumentationContentPath(section, slug))
    .matchAll(SCREENSHOT_NAME)
    .next().value?.[1]

export const hasDocumentationCode = (
  section: DocumentationSectionKey,
  slug: string,
  minimumLines: number
): boolean =>
  getRawContent(getDocumentationContentPath(section, slug))
    .matchAll(/^```\w[^\n]*\n([\s\S]*?)^```$/gm)
    .some(([, code = ""]) => code.trim().split("\n").length >= minimumLines)

interface DocumentationPageSource {
  sourcePath: string
  content: string
  headings: ReadonlyArray<DocumentationHeading>
}

const resolveLinkTarget = (destinationPath: string) =>
  docsCatalog.sections.find(
    (section) =>
      destinationPath === section.root ||
      destinationPath.startsWith(`${section.root}/`)
  )

const getDocumentationPageSource = (
  section: DocumentationSectionKey,
  page: DocumentationPage
): DocumentationPageSource => {
  const sourcePath = getDocumentationContentPath(section, page.slug)
  const content = getRawContent(sourcePath)
  const headings = getDocumentationHeadings(content)
  const headingIds = new Set<string>()

  for (const heading of headings) {
    if (headingIds.has(heading.id)) {
      throw new Error(
        `Duplicate documentation heading "${heading.id}": ${sourcePath}`
      )
    }
    headingIds.add(heading.id)
  }

  for (const [, name] of content.matchAll(SCREENSHOT_NAME)) {
    if (!getDocumentationImageExtension(name)) {
      throw new Error(
        `Documentation screenshot asset is missing: ${name} in ${sourcePath}`
      )
    }
  }

  return { sourcePath, content, headings }
}

const validateDocumentationLink = (
  destination: string,
  source: DocumentationPageSource,
  headingsByPage: ReadonlyMap<string, ReadonlyArray<DocumentationHeading>>
) => {
  if (
    !destination.startsWith("/docs") &&
    !destination.startsWith("/developer") &&
    !destination.startsWith("#")
  ) {
    return
  }

  const [destinationPath, destinationHeading] = destination.split("#")
  const isSectionHome = docsCatalog.sections.some(
    (candidate) => destinationPath === candidate.root
  )
  const isHeadingLink = destinationPath.length === 0
  const targetSection = resolveLinkTarget(destinationPath)
  const destinationSlug = destinationPath.split("/").at(-1)
  let targetHeadings: ReadonlyArray<DocumentationHeading> | undefined

  if (!isSectionHome) {
    if (isHeadingLink) {
      targetHeadings = source.headings
    } else if (targetSection && destinationSlug) {
      const targetPage = docsCatalog.resolve(
        targetSection.key,
        destinationSlug
      )?.page
      if (targetPage) {
        targetHeadings = headingsByPage.get(
          getDocumentationPageKey(targetSection.key, targetPage.slug)
        )
      }
    }
  }

  if (!isSectionHome && !targetHeadings) {
    throw new Error(
      `Broken documentation link "${destination}" in ${source.sourcePath}`
    )
  }

  if (
    destinationHeading &&
    targetHeadings &&
    !targetHeadings.some((heading) => heading.id === destinationHeading)
  ) {
    throw new Error(
      `Broken documentation heading link "${destination}" in ${source.sourcePath}`
    )
  }
}

const validateDocumentationSources = (): void => {
  const headingsByPage = new Map<string, ReadonlyArray<DocumentationHeading>>()
  const pageSources: Array<DocumentationPageSource> = []

  for (const section of docsCatalog.sections) {
    const pages = docsCatalog
      .getGroups(section.key)
      .flatMap((group) => group.pages)

    for (const page of pages) {
      const source = getDocumentationPageSource(section.key, page)
      headingsByPage.set(
        getDocumentationPageKey(section.key, page.slug),
        source.headings
      )
      pageSources.push(source)
    }
  }

  for (const source of pageSources) {
    for (const [, destination] of source.content.matchAll(
      /\[[^\]]+\]\(([^)]+)\)/g
    )) {
      validateDocumentationLink(destination, source, headingsByPage)
    }
  }
}

interface DocumentationMarkdownFile {
  readonly path: string
  readonly content: string
}

export interface DocumentationSitemapPage {
  readonly url: string
  readonly markdownUrl: string
  readonly title: string
  readonly description: string
}

const listSectionPages = () =>
  docsCatalog.sections.flatMap((section) =>
    docsCatalog
      .getGroups(section.key)
      .flatMap((group) => group.pages.map((page) => ({ section, page })))
  )

export const listDocumentationPages =
  (): ReadonlyArray<DocumentationSitemapPage> => {
    validateDocumentationSources()
    return listSectionPages().map(({ page }) => ({
      url: page.url,
      markdownUrl: page.markdownUrl,
      title: page.title,
      description: page.description,
    }))
  }

export const listDocumentationMarkdown =
  (): ReadonlyArray<DocumentationMarkdownFile> =>
    listSectionPages().map(({ section, page }) => ({
      path: page.markdownUrl,
      content: cleanDocumentationMarkdown(
        getRawContent(getDocumentationContentPath(section.key, page.slug)),
        getDocumentationImageExtension
      ),
    }))
