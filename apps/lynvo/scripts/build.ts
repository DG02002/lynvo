import { spawnSync } from "node:child_process"
import { createRequire } from "node:module"
import path from "node:path"

const require = createRequire(import.meta.url)
const appDirectory = path.resolve(import.meta.dirname, "..")
const viteCli = path.join(
  path.dirname(require.resolve("vite/package.json")),
  "bin/vite.js"
)
const environment = {
  ...process.env,
  LYNVO_BUILD_TIME: process.env.LYNVO_BUILD_TIME ?? new Date().toISOString(),
}

const modeArguments = process.argv.slice(2)

const run = (arguments_: ReadonlyArray<string>): void => {
  const { status, error } = spawnSync(process.execPath, arguments_, {
    cwd: appDirectory,
    env: environment,
    stdio: "inherit",
  })
  if (error) {
    throw error
  }
  if (status !== 0) {
    process.exit(status ?? 1)
  }
}

run([viteCli, "build", "--logLevel", "warn", ...modeArguments])
run([
  viteCli,
  "build",
  "--config",
  "vite.prerender.config.ts",
  "--logLevel",
  "warn",
  ...modeArguments,
])
run([path.join(appDirectory, "scripts/prerender.ts")])
