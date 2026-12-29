import { cloudflare } from "@cloudflare/vite-plugin"
import { createDevLogger } from "@dg02002/lynvo-plugin-server-protocol/dev-logs"
import compression from "@polka/compression"
import { createLogger, defineConfig } from "vite"
import type { Plugin } from "vite"

import { createPageChunks } from "./scripts/vite-chunks.ts"
import { localCron } from "./scripts/vite-local-cron.ts"
import { loadLocalPluginServer } from "./scripts/vite-plugin-server.ts"
import {
  sharedDefine,
  sharedPlugins,
  sharedResolve,
} from "./scripts/vite-shared.ts"

const SERVER_PATH =
  /^\/(?:api|healthz|cdn-cgi|lynvo-plugin-server-assets)(?:\/|$)/

const REACT_REFRESH_MODULE = "/@react-refresh"

const servePagesFromTemplate = (): Plugin => ({
  name: "lynvo-dev-pages",
  apply: "serve",
  configureServer(server) {
    server.environments.client.addSafeModule(REACT_REFRESH_MODULE)
    const compress = compression({
      brotli: true,
      level: 4,
      mimes: /^(?:text\/(?:javascript|css)|application\/javascript)\b/iu,
    })
    server.middlewares.use((request, response, next) => {
      if (
        request.method !== "GET" ||
        SERVER_PATH.test(request.url?.split("?", 1)[0] ?? "")
      ) {
        next()
        return
      }
      response.appendHeader("Vary", "Accept-Encoding")
      compress(request, response, next)
    })
    server.middlewares.use((request, _response, next) => {
      const pathname = request.url?.split("?", 1)[0] ?? "/"
      const isPage =
        request.method === "GET" &&
        request.headers.accept?.includes("text/html") === true &&
        !SERVER_PATH.test(pathname) &&
        !/\.[a-z\d]+$/i.test(pathname)
      if (isPage) {
        request.url = "/"
        request.originalUrl = "/"
      }
      next()
    })
  },
})

const chunks = createPageChunks()

export default defineConfig(async ({ command }) => ({
  customLogger: createDevLogger(createLogger()),
  resolve: sharedResolve,
  server: { forwardConsole: true, fs: { strict: "extended" as const } },
  optimizeDeps: {
    include: [
      "@base-ui/react/*",
      "@hugeicons/react",
      "class-variance-authority",
    ],
  },
  environments: {
    ssr: { build: { minify: true } },
    client: {
      build: {
        modulePreload: { polyfill: false },
        target: "esnext",
        minify: "oxc" as const,
        cssMinify: "lightningcss" as const,
        cssTarget: "chrome107",
        manifest: true,
        rolldownOptions: {
          output: {
            chunkFileNames: ({ name }: { name: string }) =>
              `assets/${name.split("~", 1)[0]}-[hash].js`,
            codeSplitting: {
              minSize: 20_000,
              groups: [
                {
                  name: "react-core",
                  test: /node_modules[/\\](?:react|react-dom|scheduler)[/\\]/,
                  priority: 30,
                },
                {
                  name: "router-core",
                  test: /node_modules[/\\]@tanstack[/\\]/,
                  priority: 25,
                },
                ...chunks.groups,
              ],
            },
          },
        },
      },
    },
  },
  plugins: [
    servePagesFromTemplate(),
    localCron(),
    sharedPlugins(),
    {
      ...chunks.plugin,
      applyToEnvironment: ({ name }: { name: string }) => name === "client",
    },
    cloudflare({
      auxiliaryWorkers:
        command === "serve" ? await loadLocalPluginServer() : [],
    }),
  ],
  define: sharedDefine,
}))
