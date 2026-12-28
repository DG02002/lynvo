import { bindings, defineConfig } from "cf/config"

const entrypoint = await import("./src/index.ts", {
  with: { type: "cf-worker" },
})

export default defineConfig(({ mode }) => ({
  worker: {
    name: "__PROJECT_NAME__",
    entrypoint,
    compatibilityDate: "2026-12-24",
    compatibilityFlags:
      mode === "development" ? [] : ["global_fetch_strictly_public"],
    assets: {},
    env: {
      ENVIRONMENT: bindings.text(
        mode === "development" ? "development" : "production"
      ),
      LYNVO_PLUGIN_SERVER_API_KEY: bindings.secret(),
    },
  },
}))
