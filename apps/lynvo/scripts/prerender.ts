import { createHash } from "node:crypto"
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"

import type { Manifest, ManifestChunk } from "vite"

import type { PrerenderEntry, RenderedPage } from "../app/entry.prerender.tsx"
import { styleLibraryShell } from "./library-shell-styles.ts"

const APP_DIRECTORY = path.resolve(import.meta.dirname, "..")
const OUTPUT_DIRECTORY = path.join(
  APP_DIRECTORY,
  ".cloudflare/output/v1/workers/default/assets"
)
const ROUTES_DIRECTORY = path.join(APP_DIRECTORY, "app/routes")
const ENTRY_MODULES = ["index.html", "app/app-client.tsx"]
const APP_SHELL_MODULES = ["app/app-runtime.ts"]
const SAVE_LIBRARY_MODULE = "app/components/save-list/gallery-library.tsx"
const OFFLINE_MODULES = [
  "app/features/links/use-link-actions/commands.ts",
  "app/components/save-list/gallery-group-browser.tsx",
  "app/components/save-list/finder-browser.tsx",
  "app/components/save-list/save-list-browser.tsx",
]
const CORE_FONT = /inter-core-[^/]*\.woff2$/
const HOISTED_TAG = /^(?:<title>[\s\S]*?<\/title>|<(?:meta|link)\b[^>]*?\/?>)/

const importPrerenderModule = async (): Promise<PrerenderEntry> => {
  const module: { entry: PrerenderEntry } = await import(
    pathToFileURL(
      path.join(APP_DIRECTORY, ".cache/prerender/entry.prerender.js")
    ).href
  )
  return module.entry
}

const readManifest = async (): Promise<Manifest> => {
  const manifest: Manifest = JSON.parse(
    await readFile(path.join(OUTPUT_DIRECTORY, ".vite/manifest.json"), "utf8")
  )
  const missingModule = [SAVE_LIBRARY_MODULE, ...OFFLINE_MODULES].find(
    (file) => !manifest[file]
  )
  if (missingModule) {
    throw new Error(`${missingModule} is missing from the client build.`)
  }
  return manifest
}

const toRouteId = (file: string): string => {
  const name = file.replace(/\.tsx$/, "")
  const id = `/${name.replaceAll(".", "/")}`.replace(/\/index$/, "/")
  return name === "__root" ? "__root__" : id
}

const readRouteFiles = async (): Promise<ReadonlyMap<string, string>> => {
  const files = await readdir(ROUTES_DIRECTORY, { recursive: true })
  return new Map(
    files
      .filter((file) => file.endsWith(".tsx"))
      .map((file) => [toRouteId(file), `app/routes/${file}`])
  )
}

const collectChunks = (
  manifest: Manifest,
  roots: ReadonlyArray<string>
): ReadonlyArray<ManifestChunk> => {
  const chunks = new Map<string, ManifestChunk>()
  const visit = (key: string): void => {
    const chunk = manifest[key]
    if (!chunk || chunks.has(key)) {
      return
    }
    chunks.set(key, chunk)
    for (const imported of chunk.imports ?? []) {
      visit(imported)
    }
  }
  for (const root of roots) {
    visit(root)
  }
  return [...chunks.values()]
}

const unique = (values: ReadonlyArray<string>): ReadonlyArray<string> => [
  ...new Set(values),
]

interface PageAssets {
  readonly scripts: ReadonlyArray<string>
  readonly styles: ReadonlyArray<string>
}

const splitHoistedTags = (markup: string) => {
  let body = markup
  const tags: Array<string> = []
  for (;;) {
    const tag = HOISTED_TAG.exec(body)?.[0]
    if (!tag) {
      return { head: tags.join("\n    "), body }
    }
    tags.push(tag)
    body = body.slice(tag.length)
  }
}

const toOutputFile = (pagePath: string): string =>
  pagePath === "/" ? "index.html" : `${pagePath.slice(1)}.html`

const writeOutput = async (file: string, content: string): Promise<void> => {
  const target = path.join(OUTPUT_DIRECTORY, file)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, content)
}

const hashOf = (content: string): string =>
  createHash("sha256").update(content).digest("hex").slice(0, 16)

const readTemplate = async () => {
  const [html, init, preview] = await Promise.all([
    readFile(path.join(OUTPUT_DIRECTORY, "index.html"), "utf8"),
    readFile(path.join(OUTPUT_DIRECTORY, "init.js"), "utf8"),
    readFile(path.join(OUTPUT_DIRECTORY, "first-screen.js"), "utf8"),
  ])
  const initScript = `/init.js?v=${hashOf(init)}`
  const previewScript = "/first-screen.js?v=" + hashOf(preview)
  return {
    template: html.replace("/init.js", initScript),
    initScript,
    preview,
    previewScript,
  }
}

const describeForSearch = (
  app: PrerenderEntry,
  { path: pagePath, title, description }: RenderedPage
): string => {
  const markdown = app.markdownAlternates[pagePath]
  const structuredData = app.createStructuredData({
    path: pagePath,
    title,
    description,
  })
  const markdownTag = markdown
    ? `\n    <link rel="alternate" type="text/markdown" href="${markdown}" />`
    : ""
  const structuredDataTag = structuredData
    ? `\n    <script type="application/ld+json">${structuredData}</script>`
    : ""
  return `${markdownTag}${structuredDataTag}`
}

const main = async (): Promise<void> => {
  const [
    app,
    manifest,
    routeFiles,
    { template, initScript, preview, previewScript },
  ] = await Promise.all([
    importPrerenderModule(),
    readManifest(),
    readRouteFiles(),
    readTemplate(),
  ])
  const fontFile = Object.values(manifest)
    .flatMap((chunk) => chunk.assets ?? [])
    .find((file) => CORE_FONT.test(file))
  if (!fontFile) {
    throw new Error("The core font is missing from the client build.")
  }

  const findAssets = (
    routeIds: ReadonlyArray<string>,
    modules: ReadonlyArray<string>
  ): PageAssets => {
    const routeModules = routeIds.flatMap((routeId) => {
      const file = routeFiles.get(routeId)
      if (!file) {
        throw new Error(`No route file matches ${routeId}`)
      }
      return Object.keys(manifest).filter((key) =>
        key.startsWith(`${file}?tsr-split=component`)
      )
    })
    const chunks = collectChunks(manifest, [
      ...ENTRY_MODULES,
      ...routeModules,
      ...modules,
    ])
    return {
      scripts: unique(chunks.map((chunk) => `/${chunk.file}`)),
      styles: unique(
        chunks.flatMap((chunk) => (chunk.css ?? []).map((file) => `/${file}`))
      ),
    }
  }

  const renderDocument = async (
    pagePath: string,
    kind: "page" | "shell"
  ): Promise<{ html: string; assets: PageAssets; page: RenderedPage }> => {
    const page = await app.renderPage(pagePath)
    const { markup, routeIds, modules } = page
    if (/<script\b/i.test(markup)) {
      throw new Error(`${pagePath} rendered an inline script.`)
    }
    const { head, body } = splitHoistedTags(markup)
    const isApp = routeIds.includes("/_app")
    const assets = findAssets(routeIds, [
      ...modules,
      ...(isApp ? APP_SHELL_MODULES : []),
      ...(pagePath === "/save" ? [SAVE_LIBRARY_MODULE] : []),
    ])
    const preload = [
      ...(pagePath === "/save"
        ? [
            `<link rel="preload" href="${previewScript}" as="script" fetchpriority="high" />`,
          ]
        : []),
      `<link rel="preload" href="/${fontFile}" as="font" type="font/woff2" crossorigin />`,
      ...(isApp
        ? ['<link rel="preconnect" href="https://image.tmdb.org" />']
        : []),
      ...assets.scripts
        .filter((href) => !template.includes(href))
        .map(
          (href) =>
            `<link rel="modulepreload" crossorigin${pagePath === "/save" ? ' fetchpriority="low"' : ""} href="${href}" />`
        ),
    ].join("\n    ")
    const pageStyles = assets.styles
      .filter((href) => !template.includes(href))
      .map((href) => `<link rel="stylesheet" crossorigin href="${href}" />\n  `)
      .join("")
    const html = template
      .replace(
        "<!--page-head-->",
        () => `${head}${kind === "page" ? describeForSearch(app, page) : ""}`
      )
      .replace("<!--page-preload-->", () => preload)
      .replace("<!--page-body-->", () =>
        pagePath === "/save"
          ? body +
            `<script src="${previewScript}" data-build="` +
            process.env.LYNVO_BUILD_TIME +
            '"></script>'
          : body
      )
      .replace("</head>", () => `${pageStyles}</head>`)
      .replace('<div id="root"', `<div id="root" data-prerendered="${kind}"`)
    if (pagePath === "/save") {
      const shell = await styleLibraryShell(html, preview, OUTPUT_DIRECTORY)
      return { html: shell, assets, page }
    }
    return { html, assets, page }
  }

  const shareCards = await Promise.all(
    app.publicPaths.map(async (pagePath) => {
      const { html, page } = await renderDocument(pagePath, "page")
      if (!page.isFound) {
        throw new Error(`${pagePath} did not render.`)
      }
      await writeOutput(toOutputFile(pagePath), html)
      return {
        path: pagePath,
        title: page.title,
        description: page.description,
        visual: app.describeShareVisual(pagePath),
      }
    })
  )
  await writeFile(
    path.join(APP_DIRECTORY, ".cache/prerender/share-cards.json"),
    JSON.stringify(shareCards)
  )
  const notFound = await renderDocument(app.notFoundPath, "page")
  await writeOutput("404.html", notFound.html)

  const shells = await Promise.all(
    app.shellPaths.map(async (shellPath) => {
      const rendered = await renderDocument(shellPath, "shell")
      await writeOutput(toOutputFile(shellPath), rendered.html)
      return { shellPath, ...rendered }
    })
  )

  const precacheShells = shells.filter(({ shellPath }) =>
    [
      "/save",
      "/settings",
      "/auth/log-in",
      "/auth/sign-in-with-another-device",
    ].includes(shellPath)
  )
  const entryStyles = [
    ...template.matchAll(/<link rel="stylesheet"[^>]*href="([^"]+)"/g),
  ].map(([, href]) => href)
  const precache = unique([
    ...precacheShells.map(({ shellPath }) => shellPath),
    initScript,
    previewScript,
    `/${fontFile}`,
    ...entryStyles,
    ...precacheShells.flatMap(({ assets }) => [
      ...assets.scripts,
      ...assets.styles,
    ]),
    ...collectChunks(manifest, OFFLINE_MODULES).map(
      (chunk) => `/${chunk.file}`
    ),
  ])
  const buildId = hashOf(
    JSON.stringify(precache) + precacheShells.map(({ html }) => html).join("\n")
  )
  const workerTemplate = await readFile(
    path.join(APP_DIRECTORY, "sw.js"),
    "utf8"
  )
  await Promise.all([
    writeOutput(
      "sw.js",
      workerTemplate
        .replace("__BUILD_ID__", buildId)
        .replace("__PRECACHE__", () => JSON.stringify(precache, null, 2))
    ),
    writeOutput("sitemap.xml", app.sitemapXml),
    writeOutput("llms.txt", app.llmsText),
    ...app.markdownFiles.map((file) =>
      writeOutput(file.path.slice(1), file.content)
    ),
  ])
  await rm(path.join(OUTPUT_DIRECTORY, ".vite"), {
    recursive: true,
    force: true,
  })
  process.stdout.write(
    `Prerendered ${app.publicPaths.length} pages, ${shells.length} shells and ${app.markdownFiles.length} Markdown files.\n`
  )
}

await main()
