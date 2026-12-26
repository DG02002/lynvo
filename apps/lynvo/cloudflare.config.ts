import { bindings, defineConfig, exports, triggers } from "cf/config"

import pkg from "./package.json" with { type: "json" }

const entrypoint = await import("./workers/index.ts", {
  with: { type: "cf-worker" },
})

export default defineConfig(({ mode }) => {
  const isDev = mode === "development"
  const pluginServer = isDev
    ? "lynvo-plugin-server-local"
    : "lynvo-plugin-server"
  return {
    worker: {
      name: "lynvo",
      entrypoint,
      compatibilityDate: "2026-12-24",
      compatibilityFlags: isDev
        ? ["nodejs_als"]
        : ["nodejs_als", "global_fetch_strictly_public"],
      assets: {
        notFoundHandling: "404-page",
        htmlHandling: "drop-trailing-slash",
        runWorkerFirst: ["/api/*", "/healthz"],
      },
      triggers: [
        triggers.scheduled({ schedule: "9 * * * *" }),
        triggers.scheduled({ schedule: "41 3 * * *" }),
      ],
      exports: {
        UserRealtimeRoom: exports.durableObject({ storage: "sqlite" }),
        DevicePairingRoom: exports.durableObject({ storage: "sqlite" }),
        AuthRateLimiter: exports.durableObject({ state: "deleted" }),
        PluginServerCredentialVault: exports.durableObject({
          state: "deleted",
        }),
      },
      env: {
        ASSETS: bindings.assets(),
        DB: bindings.d1({
          name: "lynvo-db",
          id: "73b57c79-ae21-4da3-b531-0966a21041c1",
        }),
        LYNVO_PLUGIN_SERVER: bindings.worker({ worker: pluginServer }),
        ARTWORK_CACHE: bindings.worker({
          worker: pluginServer,
          exportName: "ArtworkCache",
        }),
        CF_VERSION_METADATA: bindings.versionMetadata(),
        RL_AUTH: bindings.rateLimit({
          namespace: "3001",
          simple: { limit: isDev ? 1000 : 5, period: 60 },
        }),
        RL_MUTATION: bindings.rateLimit({
          namespace: "3002",
          simple: { limit: isDev ? 1000 : 60, period: 60 },
        }),
        RL_EXTRACT: bindings.rateLimit({
          namespace: "3003",
          simple: { limit: isDev ? 1000 : 30, period: 60 },
        }),
        RL_ARTWORK: bindings.rateLimit({
          namespace: "3004",
          simple: { limit: isDev ? 1000 : 30, period: 60 },
        }),
        GOOGLE_CLIENT_ID: bindings.secret(),
        GOOGLE_CLIENT_SECRET: bindings.secret(),
        PLUGIN_CREDENTIAL_ENCRYPTION_KEY: bindings.secret(),
        MANAGED_PLUGIN_SERVER_API_KEY: bindings.secret(),
        SESSION_SIGNING_KEY: isDev
          ? bindings.text(
              process.env.SESSION_SIGNING_KEY ??
                "lynvo-local-session-signing-key"
            )
          : bindings.secret(),
        ENVIRONMENT: bindings.text(isDev ? "development" : "production"),
        SERVICE_VERSION: bindings.text(
          process.env.SERVICE_VERSION ?? pkg.version
        ),
        COMMIT_HASH: bindings.text(process.env.COMMIT_HASH ?? "local"),
        LOG_SAMPLE_RATE: bindings.text(isDev ? "1" : "0.25"),
        LYNVO_NO_AUTH: bindings.text(
          isDev && process.env.LYNVO_NO_AUTH === "true" ? "true" : "false"
        ),
      },
      observability: {
        enabled: true,
        logs: { headSamplingRate: 1, invocationLogs: false },
        traces: { enabled: true, headSamplingRate: 0.1 },
      },
    },
  }
})
