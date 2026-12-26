import { readFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import path from "node:path"

import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin"
import { configDefaults, defineConfig } from "vitest/config"

const workerdTests = "tests/**/*.workerd.test.ts"
const clientTests = "tests/**/*.client.test.tsx"

const shared = {
  resolve: { tsconfigPaths: true },
  define: { __BUILD_TIME__: JSON.stringify("2026-12-24T00:00:00.000Z") },
}

export default defineConfig({
  test: {
    fsModuleCache: true,
    projects: [
      {
        ...shared,
        test: {
          name: "node",
          environment: "node",
          include: ["tests/**/*.test.ts"],
          exclude: [...configDefaults.exclude, workerdTests],
        },
      },
      {
        ...shared,
        plugins: [
          cloudflareTest({
            config: true,
            miniflare: {
              bindings: {
                GOOGLE_CLIENT_ID: "test-client",
                GOOGLE_CLIENT_SECRET: "test-client-secret",
                PLUGIN_CREDENTIAL_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString(
                  "base64"
                ),
                MANAGED_PLUGIN_SERVER_API_KEY: "test-managed-key",
                SESSION_SIGNING_KEY: "test-session-signing-key",
                LOG_SAMPLE_RATE: "0",
                TEST_MIGRATIONS: await readD1Migrations(
                  path.join(import.meta.dirname, "migrations")
                ),
              },
              workers: [
                {
                  name: "lynvo-plugin-server",
                  modules: true,
                  compatibilityDate: "2026-12-24",
                  script: stripTypeScriptTypes(
                    readFileSync(
                      path.join(
                        import.meta.dirname,
                        "tests/support/managed-plugin-server.ts"
                      ),
                      "utf8"
                    )
                  ),
                },
              ],
            },
          }),
        ],
        test: {
          name: "workerd",
          testTimeout: 5000,
          include: [workerdTests],
          setupFiles: ["./tests/support/apply-migrations.ts"],
        },
      },
      {
        ...shared,
        test: {
          name: "client",
          environment: "happy-dom",
          include: [clientTests],
        },
      },
    ],
  },
})
