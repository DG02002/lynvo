import { fileURLToPath } from "node:url"

import tailwindcss from "@tailwindcss/vite"
import { tanstackRouter } from "@tanstack/router-plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { cn } from "cn/vite"
import type { PluginOption } from "vite"

import pkg from "../package.json" with { type: "json" }
import { docsContent } from "./vite-docs.ts"
import { directIconImports } from "./vite-icons.ts"

const buildTime = process.env.LYNVO_BUILD_TIME ?? new Date().toISOString()

export const sharedDefine = {
  __APP_VERSION__: JSON.stringify(process.env.SERVICE_VERSION ?? pkg.version),
  __BUILD_TIME__: JSON.stringify(buildTime),
  "process.env.DISABLE_USAGE_LIMITS": JSON.stringify(
    process.env.DISABLE_USAGE_LIMITS ?? ""
  ),
}

export const sharedResolve = {
  tsconfigPaths: true,
  alias: [
    {
      find: /^cn$/,
      replacement: fileURLToPath(
        new URL("../app/lib/utils.ts", import.meta.url)
      ),
    },
  ],
}

export const sharedPlugins = (): Array<PluginOption> => [
  directIconImports(),
  docsContent(),
  tanstackRouter({
    target: "react",
    routesDirectory: "./app/routes",
    generatedRouteTree: "./app/routeTree.gen.ts",
    autoCodeSplitting: true,
  }),
  viteReact({ compiler: { experimentalSsrTransform: true } }),
  tailwindcss(),
  cn({
    content: ["app/**/*.{ts,tsx,mdx}"],
    css: "app/app.css",
    out: "app/lib/cn-tables.ts",
  }),
]
