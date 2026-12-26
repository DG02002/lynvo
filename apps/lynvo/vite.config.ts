import { exec, execFileSync } from "node:child_process"
import { readFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"

import { cloudflare } from "@cloudflare/vite-plugin"
import mdx from "@mdx-js/rollup"
import { reactRouter } from "@react-router/dev/vite"
import rehypeShikiFromHighlighter from "@shikijs/rehype/core"
import { transformerMetaHighlight } from "@shikijs/transformers"
import tailwindcss from "@tailwindcss/vite"
import remarkFrontmatter from "remark-frontmatter"
import remarkGfm from "remark-gfm"
import remarkMdxFrontmatter from "remark-mdx-frontmatter"
import { createHighlighterCore } from "shiki/core"
import { createJavaScriptRegexEngine } from "shiki/engine/javascript"
import { defineConfig } from "vite"
import type { Plugin, ViteDevServer } from "vite"

import { parseDocumentationFrontmatter } from "./app/features/site/docs/docs-frontmatter.ts"

const DOCS_SHIKI_THEMES = {
  light: "night-owl-light",
  dark: "houston",
} as const

// Copy the launcher flag into the Worker binding; app code reads only env.LYNVO_NO_AUTH.
const developmentAuthBypass = process.env.LYNVO_NO_AUTH === "true"

const loadDocumentationFrontmatter = async (
  filePath: string,
  addWatchFile: (filePath: string) => void
) => {
  addWatchFile(filePath)
  const content = await readFile(filePath, "utf8")
  const frontmatter = parseDocumentationFrontmatter(content, filePath)

  return `export default ${JSON.stringify(frontmatter)}`
}

const loadDocumentationLastModified = (
  filePath: string,
  addWatchFile: (filePath: string) => void
) => {
  addWatchFile(filePath)
  let lastModified: string | undefined

  try {
    const gitDate = execFileSync(
      "git",
      ["log", "-1", "--format=%cs", "--", filePath],
      {
        cwd: dirname(filePath),
        encoding: "utf8",
      }
    ).trim()
    if (gitDate) {
      lastModified = gitDate
    }
  } catch {
    // Git metadata may not be available in packaged build environments.
  }

  return `export default ${JSON.stringify(lastModified)}`
}

const loadRawDocumentation = async (
  filePath: string,
  addWatchFile: (filePath: string) => void
) => {
  addWatchFile(filePath)
  const content = await readFile(filePath, "utf8")
  return `export default ${JSON.stringify(content)}`
}

const docsHighlighter = await createHighlighterCore({
  themes: [
    import("@shikijs/themes/night-owl-light"),
    import("@shikijs/themes/houston"),
  ],
  langs: [
    import("@shikijs/langs/typescript"),
    import("@shikijs/langs/json"),
    import("@shikijs/langs/jsonc"),
    import("@shikijs/langs/shellscript"),
    import("@shikijs/langs/dotenv"),
  ],
  engine: createJavaScriptRegexEngine(),
})

const docsRaw = (): Plugin => ({
  name: "docs-raw",
  enforce: "pre" as const,
  resolveId(source: string, importer: string | undefined) {
    if (!importer) {
      return undefined
    }

    const query = [
      "?docs-raw",
      "?docs-last-modified",
      "?docs-frontmatter",
    ].find((candidate) => source.endsWith(candidate))
    if (!query) {
      return undefined
    }

    const sourcePath = source.slice(0, -query.length)
    const filePath = sourcePath.startsWith("/")
      ? sourcePath
      : resolve(dirname(importer), sourcePath)

    return `\0${query.slice(1)}:${filePath}`
  },
  load(id: string) {
    if (id.startsWith("\0docs-frontmatter:")) {
      return loadDocumentationFrontmatter(
        id.slice("\0docs-frontmatter:".length),
        (filePath) => this.addWatchFile(filePath)
      )
    }

    if (id.startsWith("\0docs-last-modified:")) {
      return loadDocumentationLastModified(
        id.slice("\0docs-last-modified:".length),
        (filePath) => this.addWatchFile(filePath)
      )
    }

    return id.startsWith("\0docs-raw:")
      ? loadRawDocumentation(id.slice("\0docs-raw:".length), (filePath) =>
          this.addWatchFile(filePath)
        )
      : undefined
  },
})

function wranglerTypesWatcher() {
  return {
    name: "wrangler-types-watcher",
    configureServer(server: ViteDevServer) {
      server.watcher.add("wrangler.jsonc")
      server.watcher.on("change", (path: string) => {
        if (path.endsWith("wrangler.jsonc")) {
          console.log("wrangler.jsonc changed, running wrangler types...")
          exec("pnpm run cf-typegen", (err, _stdout, stderr) => {
            if (err) {
              console.error("Error running wrangler types:", stderr)
            } else {
              console.log("Worker types updated.")
            }
          })
        }
      })
    },
  }
}

const localCron = (): Plugin => ({
  name: "lynvo-local-cron",
  apply: "serve",
  configureServer(server) {
    const { httpServer } = server
    httpServer?.once("listening", () => {
      const localUrl = server.resolvedUrls?.local[0]
      if (!localUrl) {
        server.config.logger.warn(
          "Local cron not started: no local URL resolved"
        )
        return
      }
      const scheduledUrl = new URL("/cdn-cgi/local/scheduled", localUrl)
      scheduledUrl.searchParams.set("cron", "* * * * *")
      const shutdown = new AbortController()
      let running = false
      // Miniflare exposes scheduled handlers but does not run them on a clock.
      const runScheduled = async () => {
        if (running) {
          return
        }
        running = true
        try {
          const response = await fetch(scheduledUrl, {
            signal: AbortSignal.any([
              shutdown.signal,
              AbortSignal.timeout(30_000),
            ]),
          })
          await response.body?.cancel()
          if (!response.ok) {
            server.config.logger.warn(
              `Local cron returned HTTP ${response.status}`
            )
          }
        } catch (error) {
          if (!shutdown.signal.aborted) {
            server.config.logger.error(`Local cron failed: ${String(error)}`)
          }
        } finally {
          running = false
        }
      }
      const interval = setInterval(() => {
        void runScheduled()
      }, 60_000)
      interval.unref?.()
      httpServer.once("close", () => {
        clearInterval(interval)
        shutdown.abort()
      })
    })
  },
})

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  // Lazy routes, always-mounted providers, and deferred UI reach these packages
  // through separate entry paths. Pre-bundle them up front so Vite does not
  // change the module graph mid-session or duplicate React during hydration.
  optimizeDeps: {
    include: [
      "@base-ui/react/*",
      "@hugeicons/core-free-icons",
      "@hugeicons/react",
      "@shikijs/langs/json",
      "@shikijs/themes/houston",
      "@shikijs/themes/night-owl-light",
      "@tanstack/react-form",
      "class-variance-authority",
      "effect",
      "lucide-react",
      "shiki/core",
      "shiki/engine/javascript",
    ],
  },
  plugins: [
    docsRaw(),
    {
      ...mdx({
        remarkPlugins: [
          remarkGfm,
          remarkFrontmatter,
          [remarkMdxFrontmatter, { name: "frontmatter" }],
        ],
        rehypePlugins: [
          [
            rehypeShikiFromHighlighter,
            docsHighlighter,
            {
              themes: DOCS_SHIKI_THEMES,
              transformers: [transformerMetaHighlight()],
            },
          ],
        ],
      }),
    },
    wranglerTypesWatcher(),
    localCron(),
    cloudflare({
      config: (config) => ({
        vars: {
          ...config.vars,
          LYNVO_NO_AUTH: developmentAuthBypass ? "true" : "false",
        },
      }),
      viteEnvironment: { name: "ssr" },
      auxiliaryWorkers: [
        {
          configPath: "../lynvo-plugin-server/wrangler.jsonc",
        },
      ],
    }),
    tailwindcss(),
    reactRouter(),
  ],
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    "process.env.DISABLE_USAGE_LIMITS": JSON.stringify(
      process.env.DISABLE_USAGE_LIMITS ?? ""
    ),
  },
})
