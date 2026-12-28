import { defineConfig } from "vite"

import {
  sharedDefine,
  sharedPlugins,
  sharedResolve,
} from "./scripts/vite-shared.ts"

export default defineConfig({
  publicDir: false,
  resolve: sharedResolve,
  ssr: { noExternal: true },
  build: {
    ssr: "app/entry.prerender.tsx",
    outDir: ".cache/prerender",
    emptyOutDir: true,
    target: "esnext",
    minify: false,
    ssrEmitAssets: false,
  },
  plugins: sharedPlugins(),
  define: {
    ...sharedDefine,
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
})
