import { globSync, readFileSync } from "node:fs"

import { parse } from "postcss"

function report(node, message) {
  const { input, start } = node.source
  process.stderr.write(`${input.file}:${start.line} ${message}\n`)
  process.exitCode = 1
}

for (const file of globSync("apps/lynvo/app/**/*.css")) {
  const sheet = parse(readFileSync(file, "utf8"), { from: file })
  sheet.walkComments((node) => report(node, "Remove CSS comment"))
  sheet.walkDecls((node) => {
    const { parent, prop, value } = node
    if (
      prop.startsWith("--") &&
      (parent.name === "theme" || [":root", ".dark"].includes(parent.selector))
    ) {
      return
    }
    if (
      /#[a-f\d]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\(/i.test(
        value
      )
    ) {
      report(node, "Use a color token")
    }
    if (prop === "font-size" && /\dpx\b/i.test(value)) {
      report(node, "Use relative type sizes")
    }
    if (
      /^border(?:-.*)?-radius$/.test(prop) &&
      value !== "0" &&
      !value.includes("var(")
    ) {
      report(node, "Use a radius token")
    }
  })
}
