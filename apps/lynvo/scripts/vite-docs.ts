import { execFileSync } from "node:child_process"
import { readFile } from "node:fs/promises"
import path from "node:path"

import mdx from "@mdx-js/rollup"
import remarkFrontmatter from "remark-frontmatter"
import remarkGfm from "remark-gfm"
import remarkMdxFrontmatter from "remark-mdx-frontmatter"
import type { Plugin } from "vite"

import { parseDocumentationFrontmatter } from "../app/features/site/docs/docs-frontmatter.ts"
import { getDocumentationHeadings } from "../app/features/site/docs/docs-heading.ts"

const QUERIES = ["docs-details", "docs-frontmatter", "docs-raw"] as const
type DocsQuery = (typeof QUERIES)[number]

const readLastModified = (filePath: string): string | undefined => {
  try {
    const date = execFileSync(
      "git",
      ["log", "-1", "--format=%cs", "--", filePath],
      { cwd: path.dirname(filePath), encoding: "utf8" }
    ).trim()
    return date || undefined
  } catch {
    return undefined
  }
}

const readDocsValue = async (query: DocsQuery, filePath: string) => {
  const content = await readFile(filePath, "utf8")
  switch (query) {
    case "docs-frontmatter":
      return parseDocumentationFrontmatter(content, filePath)
    case "docs-details":
      return {
        headings: getDocumentationHeadings(content),
        lastModified: readLastModified(filePath),
      }
    default:
      return content
  }
}

const docsQueries = (): Plugin => ({
  name: "lynvo-docs-queries",
  enforce: "pre",
  resolveId(source, importer) {
    const query = QUERIES.find((candidate) => source.endsWith(`?${candidate}`))
    if (!importer || !query) {
      return undefined
    }
    const sourcePath = source.slice(0, -(query.length + 1))
    const filePath = path.isAbsolute(sourcePath)
      ? sourcePath
      : path.resolve(path.dirname(importer), sourcePath)
    return `\0${query}:${filePath}`
  },
  async load(id) {
    const query = QUERIES.find((candidate) => id.startsWith(`\0${candidate}:`))
    if (!query) {
      return undefined
    }
    const filePath = id.slice(query.length + 2)
    this.addWatchFile(filePath)
    return `export default ${JSON.stringify(await readDocsValue(query, filePath))}`
  },
})

interface MarkupNode {
  type: string
  tagName?: string
  properties?: {
    className?: string | Array<string>
    dataLang?: string
  }
  children?: Array<MarkupNode>
}

const LANGUAGE_CLASS = "language-"

const readLanguage = (code: MarkupNode): string => {
  const classNames = code.properties?.className
  const languageClass = Array.isArray(classNames)
    ? classNames.find((name) => name.startsWith(LANGUAGE_CLASS))
    : undefined
  return languageClass ? languageClass.slice(LANGUAGE_CLASS.length) : "text"
}

const labelCodeBlocks = (node: MarkupNode): void => {
  const code = node.children?.[0]
  if (node.tagName === "pre" && code?.tagName === "code") {
    node.properties = { ...node.properties, dataLang: readLanguage(code) }
    code.properties = {}
    return
  }
  for (const child of node.children ?? []) {
    labelCodeBlocks(child)
  }
}

export const docsContent = (): Array<Plugin> => [
  docsQueries(),
  {
    enforce: "pre",
    ...mdx({
      remarkPlugins: [
        remarkGfm,
        remarkFrontmatter,
        [remarkMdxFrontmatter, { name: "frontmatter" }],
      ],
      rehypePlugins: [() => labelCodeBlocks],
    }),
  } as Plugin,
]
