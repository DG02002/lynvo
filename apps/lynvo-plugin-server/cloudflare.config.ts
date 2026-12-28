import { bindings, defineConfig, exports } from "cf/config"

import pkg from "./package.json" with { type: "json" }

const entrypoint = await import("./src/index.ts", {
  with: { type: "cf-worker" },
})

export default defineConfig(({ mode }) => {
  const local = mode === "development"
  const name = local ? "lynvo-plugin-server-local" : "lynvo-plugin-server"
  return {
    worker: {
      name,
      entrypoint,
      compatibilityDate: "2026-12-24",
      compatibilityFlags: local
        ? ["nodejs_compat"]
        : ["nodejs_compat", "global_fetch_strictly_public"],
      workersDev: false,
      previewUrls: false,
      observability: {
        enabled: true,
        logs: { headSamplingRate: 1, invocationLogs: false },
        traces: { enabled: true, headSamplingRate: 0.1 },
      },
      cache: { enabled: true },
      env: {
        ENVIRONMENT: bindings.text(local ? "development" : "production"),
        SERVICE_VERSION: bindings.text(
          process.env.SERVICE_VERSION ?? pkg.version
        ),
        COMMIT_HASH: bindings.text(process.env.COMMIT_HASH || "unknown"),
        PUBLIC_ASSET_ORIGIN: bindings.text(
          local
            ? "http://localhost:5173/lynvo-plugin-server-assets"
            : "https://lynvo.dg02002.workers.dev/lynvo-plugin-server-assets"
        ),
        PLUGIN_SERVER_AUTH_KEY: bindings.secret(),
        TMDB_API_READ_ACCESS_TOKEN: bindings.secret(),
        CF_VERSION_METADATA: bindings.versionMetadata(),
      },
      exports: {
        default: exports.worker({ cache: { enabled: false } }),
        ArtworkCache: exports.worker({ cache: { enabled: true } }),
        LynvoPluginServerUsageLimiter: exports.durableObject({
          storage: "sqlite",
        }),
      },
    },
  }
})
