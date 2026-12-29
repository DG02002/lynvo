import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import type { Plugin } from "vite"

const ICON_PACKAGE = "@hugeicons/core-free-icons"
const ICON_IMPORT =
  /import\s*\{(?<names>[^}]*)\}\s*from\s*["']@hugeicons\/core-free-icons["'];?/g

const readIconFiles = (): ReadonlyMap<string, string> => {
  const index = fileURLToPath(
    new URL("index.barrel.js", import.meta.resolve(ICON_PACKAGE))
  )
  const files = new Map<string, string>()
  const exports = readFileSync(index, "utf8").matchAll(
    /export\s*\{(?<names>[^}]*)\}\s*from\s*'\.\/(?<file>[^']+)'/g
  )
  for (const { groups } of exports) {
    for (const [, name] of groups?.names.matchAll(/default as (\w+)/g) ?? []) {
      files.set(name, join(dirname(index), groups?.file ?? ""))
    }
  }
  return files
}

const toDirectImport = (
  specifier: string,
  files: ReadonlyMap<string, string>
): string => {
  const [name, localName = name] = specifier.split(/\s+as\s+/)
  const file = files.get(name)
  if (!file) {
    throw new Error(`${ICON_PACKAGE} has no icon named ${name}.`)
  }
  return `import ${localName} from ${JSON.stringify(file)};`
}

export const directIconImports = (): Plugin => {
  const files = readIconFiles()
  return {
    name: "lynvo-direct-icon-imports",
    enforce: "pre",
    transform: {
      filter: { id: /\/app\/.*\.tsx?/, code: ICON_PACKAGE },
      handler: (code) => ({
        code: code.replaceAll(ICON_IMPORT, (_match, names: string) =>
          names
            .split(",")
            .map((specifier) => specifier.trim())
            .filter(Boolean)
            .map((specifier) => toDirectImport(specifier, files))
            .join("")
        ),
        map: null,
      }),
    },
  }
}
