import { cloudflareTest } from "@cloudflare/vitest-plugin"
import { defineConfig } from "vitest/config"

export default defineConfig({
  plugins: [
    cloudflareTest({
      config: true,
      miniflare: {
        bindings: {
          PLUGIN_SERVER_AUTH_KEY: "test-api-key",
          TMDB_API_READ_ACCESS_TOKEN: "test-token",
        },
      },
    }),
  ],
  test: {
    fsModuleCache: true,
    include: ["tests/**/*.test.ts"],
  },
})
