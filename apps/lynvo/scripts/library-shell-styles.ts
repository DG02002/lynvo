import { readFile } from "node:fs/promises"
import path from "node:path"

import { parse } from "postcss"

const extractStyles = (css: string, markup: string) => {
  const classes = new Set(markup.split(/[\s"'<>]+/u))
  const sheet = parse(css)
  sheet.each((node) => {
    if (node.type === "atrule" && node.name === "layer") {
      if (node.params === "utilities") {
        node.walkRules((rule) => {
          const utility = rule.selector
            .match(/^\.((?:\\.|[\w-])+)/u)?.[1]
            ?.replaceAll("\\", "")
          if (!utility || !classes.has(utility)) {
            rule.remove()
          }
        })
        node.walkAtRules((rule) => {
          if (!rule.nodes?.length) {
            rule.remove()
          }
        })
      }
      return
    }
    if (
      node.type === "atrule" &&
      node.name === "media" &&
      node.toString().includes("[data-url-field-")
    ) {
      return
    }
    if (
      node.type === "atrule" &&
      (node.name === "font-face" ||
        (node.name === "property" && node.params === "--tw-border-style"))
    ) {
      return
    }
    if (
      node.type === "rule" &&
      (node.selector === ":root" ||
        node.selector === ".dark" ||
        node.selector.startsWith("html[data-save-shell") ||
        node.selector.includes("[data-save-link-input]") ||
        node.selector.startsWith("[data-"))
    ) {
      return
    }
    node.remove()
  })
  return sheet.toString()
}

export const styleLibraryShell = async (
  html: string,
  preview: string,
  directory: string
) => {
  const styles = [
    ...html.matchAll(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/gu),
  ]
  const critical = await Promise.all(
    styles.map(async ([, file]) =>
      extractStyles(
        await readFile(path.join(directory, file), "utf8"),
        html + preview
      )
    )
  )
  let shell = html.replaceAll(
    '<link rel="modulepreload" crossorigin href=',
    '<link rel="modulepreload" crossorigin fetchpriority="low" href='
  )
  for (const [tag] of styles) {
    shell = shell.replace(
      tag,
      tag.replace('rel="stylesheet"', 'rel="preload" as="style"')
    )
  }
  return shell
    .replace("</head>", () => "<style>" + critical.join("") + "</style></head>")
    .replace("</body>", () => styles.map(([tag]) => tag).join("") + "</body>")
}
