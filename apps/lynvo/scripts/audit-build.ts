import { appendFile, readdir, readFile } from "node:fs/promises"
import path from "node:path"
import { gzipSync } from "node:zlib"

const OUTPUT_DIRECTORY = path.resolve(
  import.meta.dirname,
  "../.cloudflare/output/v1/workers/default"
)
const ASSETS_DIRECTORY = path.join(OUTPUT_DIRECTORY, "assets")
const PAGES = [
  { file: "index.html", page: "/", scriptTarget: 130 },
  { file: "save.html", page: "/save", scriptTarget: 150 },
  { file: "settings.html", page: "/settings" },
  { file: "docs/start-guide.html", page: "/docs/start-guide" },
  { file: "pricing.html", page: "/pricing" },
  { file: "changelog.html", page: "/changelog" },
]
const STYLE_TARGET = 31
const LOCAL_ONLY_TEXT = ["dev@localhost", "lynvo-development-subject"]
const HIGHLIGHTER_TEXT = "createShaderModule"
const PAGES_WITHOUT_HIGHLIGHTER = new Set(["/", "/save"])

const measure = async (file: string): Promise<number> =>
  gzipSync(await readFile(path.join(ASSETS_DIRECTORY, file))).length / 1024

const sum = (values: ReadonlyArray<number>): number =>
  values.reduce((total, value) => total + value, 0)

const formatSize = (size: number, target?: number): string => {
  const isOver = target !== undefined && size > target
  return `${size.toFixed(1)} KB${target ? ` / ${target}` : ""}${isOver ? " ⚠️" : ""}`
}

const listLinkedFiles = (
  html: string,
  extension: string
): ReadonlyArray<string> =>
  new Set(html.match(/\/assets\/[\w.-]+/g))
    .values()
    .filter((file) => file.endsWith(extension))
    .toArray()

const auditPage = async ({
  file,
  page,
  scriptTarget,
}: (typeof PAGES)[number]) => {
  const html = await readFile(path.join(ASSETS_DIRECTORY, file), "utf8")
  const scripts = listLinkedFiles(html, ".js")
  const styles = listLinkedFiles(html, ".css")
  const [scriptSizes, styleSizes, sources] = await Promise.all([
    Promise.all(scripts.map(measure)),
    Promise.all(styles.map(measure)),
    Promise.all(
      scripts.map((script) =>
        readFile(path.join(ASSETS_DIRECTORY, script), "utf8")
      )
    ),
  ])
  const hasHighlighter = sources.some((source) =>
    source.includes(HIGHLIGHTER_TEXT)
  )
  return {
    row: `| ${page} | ${formatSize(sum(scriptSizes), scriptTarget)} | ${formatSize(sum(styleSizes), STYLE_TARGET)} | ${formatSize(await measure(file))} |`,
    problems:
      hasHighlighter && PAGES_WITHOUT_HIGHLIGHTER.has(page)
        ? [`${page} loads the code highlighter.`]
        : [],
  }
}

const auditWorker = async () => {
  const directory = path.join(OUTPUT_DIRECTORY, "bundle")
  const names = await readdir(directory, { recursive: true })
  const modules = await Promise.all(
    names
      .values()
      .filter((name) => /\.m?js$/.test(name))
      .map((name) => readFile(path.join(directory, name)))
  )
  const source = Buffer.concat(modules)
  return {
    row: `Worker: ${(source.length / 1024).toFixed(1)} KB minified, ${(gzipSync(source).length / 1024).toFixed(1)} KB compressed`,
    problems: LOCAL_ONLY_TEXT.flatMap((text) =>
      source.includes(text) ? [`The Worker contains "${text}".`] : []
    ),
  }
}

const listLeakedFiles = async (): Promise<ReadonlyArray<string>> => {
  const names = await readdir(OUTPUT_DIRECTORY, { recursive: true })
  return names.flatMap((name) =>
    /(?:^|\/)\.(?:dev\.vars|env)/.test(name) || /^assets\/.*\.map$/.test(name)
      ? [`The output contains ${name}.`]
      : []
  )
}

const [pages, worker, leakedFiles] = await Promise.all([
  Promise.all(PAGES.map(auditPage)),
  auditWorker(),
  listLeakedFiles(),
])
const report = [
  "## Build sizes (compressed, target after the slash)",
  "",
  "| Page | JavaScript | CSS | HTML |",
  "| --- | --- | --- | --- |",
  ...pages.map(({ row }) => row),
  "",
  worker.row,
  "",
].join("\n")
process.stdout.write(report)
if (process.env.GITHUB_STEP_SUMMARY) {
  await appendFile(process.env.GITHUB_STEP_SUMMARY, report)
}

const problems = [
  ...pages.flatMap((page) => page.problems),
  ...worker.problems,
  ...leakedFiles,
]
if (problems.length > 0) {
  process.stderr.write(`${problems.join("\n")}\n`)
  process.exitCode = 1
}
