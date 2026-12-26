import { defineConfig, devices } from "playwright/test"

import { E2E_ORIGIN } from "./tests/e2e/environment.ts"

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.e2e.ts",
  outputDir: ".cache/e2e-results",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["github"], ["line"]] : "line",
  timeout: 15_000,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: E2E_ORIGIN,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node scripts/start-e2e-server.ts",
    url: `${E2E_ORIGIN}/healthz`,
    reuseExistingServer: false,
    stdout: "ignore",
  },
})
