import { stripDocumentationFrontmatter } from "./docs-frontmatter.ts"

type ScreenshotExtensionResolver = (name: string) => "webp" | undefined

type ScreenshotReplacementArguments = [
  match: string,
  name: string,
  alt: string,
  ...rest: Array<unknown>,
]

const convertNotes = (content: string) =>
  content.replaceAll(
    /<DocsNote title="([^"]+)">\s*([\s\S]*?)\s*<\/DocsNote>/g,
    (_, title: string, note: string) =>
      [
        `> **${title}**`,
        ">",
        ...note
          .trim()
          .split("\n")
          .map((line) => `> ${line}`),
      ].join("\n")
  )

const convertFaqs = (content: string) =>
  content.replaceAll(
    /<DocsFaq question="([^"]+)">\s*([\s\S]*?)\s*<\/DocsFaq>/g,
    (_, question: string, answer: string) =>
      `**${question}**\n\n${answer.trim()}`
  )

const convertScreenshots = (
  content: string,
  getScreenshotExtension: ScreenshotExtensionResolver
) =>
  content.replaceAll(
    /<DocsScreenshot\s+name="([^"]+)"\s+alt="([^"]+)"\s*(?:\/>|>[\s\S]*?<\/DocsScreenshot>)/g,
    (...parts: ScreenshotReplacementArguments) => {
      const [, name, alt] = parts
      const extension = getScreenshotExtension(name)
      return extension ? `![${alt}](images/${name}.${extension})` : ""
    }
  )

const convertCards = (content: string) =>
  content.replaceAll(/<DocsCard\s+([\s\S]*?)\/>/g, (_, attributes: string) => {
    const href = /href="([^"]+)"/.exec(attributes)?.[1]
    const title = /title="([^"]+)"/.exec(attributes)?.[1]
    const description = /description="([^"]+)"/.exec(attributes)?.[1]
    return href && title
      ? `- [${title}](${href})${description ? ` — ${description}` : ""}`
      : ""
  })

export const cleanDocumentationMarkdown = (
  content: string,
  getScreenshotExtension: ScreenshotExtensionResolver = () => undefined
) =>
  convertCards(
    convertScreenshots(
      convertFaqs(convertNotes(stripDocumentationFrontmatter(content))),
      getScreenshotExtension
    )
  )
    .replaceAll(/^<\/?(?:DocSection|DocsCards)(?:\s[^>]*)?>\s*$/gm, "")
    .replaceAll(/^<\/?CodeBlock(?:\s[^>]*)?>\s*$/gm, "")
    .replaceAll(
      /^<\/?(?:DocsFaq|DocsInstallApps|DocsScreenshot)(?:\s[^>]*)?>\s*$/gm,
      ""
    )
    .replaceAll(/\n{3,}/g, "\n\n")
    .trim()
