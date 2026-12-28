import {
  choices,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { parse as parseYaml } from "yaml"

const documentationFrontmatterSchema = struct({
  title: text,
  description: text,
  navLabel: text,
  contentType: choices(["Tutorial", "How-to", "Reference", "Conceptual"]),
})

export type DocumentationFrontmatter =
  typeof documentationFrontmatterSchema.Type

const documentationFrontmatterPattern = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/

const splitDocumentationFrontmatter = (source: string) => {
  const match = documentationFrontmatterPattern.exec(source)
  return match
    ? { serialized: match[1], content: source.slice(match[0].length) }
    : undefined
}

export const stripDocumentationFrontmatter = (source: string) =>
  splitDocumentationFrontmatter(source)?.content ?? source

export const parseDocumentationFrontmatter = (
  source: string,
  sourcePath: string
): DocumentationFrontmatter => {
  const frontmatter = splitDocumentationFrontmatter(source)
  if (!frontmatter) {
    throw new Error(`Documentation frontmatter is missing: ${sourcePath}`)
  }

  let parsedFrontmatter: unknown
  try {
    parsedFrontmatter = parseYaml(frontmatter.serialized)
  } catch (error) {
    throw new Error(`Documentation frontmatter is invalid: ${sourcePath}`, {
      cause: error,
    })
  }

  const result = documentationFrontmatterSchema.decode(parsedFrontmatter)
  if (!result.ok) {
    throw new Error(`Documentation frontmatter is invalid: ${sourcePath}`)
  }

  return result.success
}
