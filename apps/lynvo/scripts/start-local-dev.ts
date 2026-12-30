import { spawn, spawnSync } from "node:child_process"
import type { ChildProcess } from "node:child_process"
import path from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { parseArgs } from "node:util"

import { readLocalAppOrigin } from "./local-origin.ts"
import { readSeedSize } from "./seed-sizes.ts"
import { serveSeedPluginServers } from "./serve-seed-plugin-servers.ts"

const DATABASE_ID = "73b57c79-ae21-4da3-b531-0966a21041c1"
const DEFAULT_PORT = "5173"
const READINESS_TIMEOUT_MS = 120_000
const READINESS_INTERVAL_MS = 250
const SHUTDOWN_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const

const appDirectory = path.resolve(import.meta.dirname, "..")

const { values: options } = parseArgs({
  options: {
    port: { type: "string", default: DEFAULT_PORT },
    host: { type: "boolean", default: false },
    seed: { type: "boolean", default: false },
    size: { type: "string", default: "library" },
    "no-auth": { type: "boolean", default: false },
    "no-usage": { type: "boolean", default: false },
    json: { type: "boolean", default: false },
  },
})

const write = (message: string): void => {
  process.stdout.write(`${message}\n`)
}

const applyMigrations = (): void => {
  const { status } = spawnSync(
    path.join(appDirectory, "node_modules/.bin/cf"),
    [
      "d1",
      "migrations",
      "apply",
      DATABASE_ID,
      "--local",
      "--quiet",
      "--mode",
      "development",
    ],
    { cwd: appDirectory, stdio: "inherit", env: { ...process.env, CI: "1" } }
  )
  if (status !== 0) {
    throw new Error("The local database migrations did not apply.")
  }
}

const startApp = (): ChildProcess =>
  spawn(
    process.execPath,
    [
      path.join(appDirectory, "node_modules/vite/bin/vite.js"),
      "dev",
      "--strictPort",
      "--port",
      options.port,
      ...(options.host ? ["--host"] : []),
    ],
    {
      cwd: appDirectory,
      env: {
        ...process.env,
        LYNVO_NO_AUTH: String(options["no-auth"] || options.seed),
        DISABLE_USAGE_LIMITS: options["no-usage"] ? "true" : "",
        ...(options.json && { DEV_LOGS: "json" }),
      },
      stdio: "inherit",
    }
  )

const isReady = async (url: URL): Promise<boolean> => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) })
    await response.body?.cancel()
    return response.ok
  } catch {
    return false
  }
}

const waitUntilReady = async (
  url: URL,
  server: ChildProcess,
  deadline = Date.now() + READINESS_TIMEOUT_MS
): Promise<void> => {
  if (server.exitCode !== null || server.signalCode !== null) {
    throw new Error(`The server for ${url.origin} stopped before it was ready.`)
  }
  if (await isReady(url)) {
    return
  }
  if (Date.now() >= deadline) {
    throw new Error(`${url.href} was not ready in time.`)
  }
  await delay(READINESS_INTERVAL_MS)
  await waitUntilReady(url, server, deadline)
}

const runSeed = async (): Promise<void> => {
  const seed = spawn(process.execPath, ["scripts/seed.ts", options.size], {
    cwd: appDirectory,
    stdio: "inherit",
  })
  const exitCode = await new Promise<number | null>((resolve) => {
    seed.once("exit", resolve)
  })
  if (exitCode !== 0) {
    throw new Error("The seed did not finish.")
  }
}

const run = async (): Promise<void> => {
  readSeedSize(options.size)
  const seedOrigin = readLocalAppOrigin()
  if (options.seed && (seedOrigin.port || "80") !== options.port) {
    throw new Error(
      `The seed writes to ${seedOrigin.origin}. Set LYNVO_SEED_ORIGIN to http://localhost:${options.port}, or drop --port.`
    )
  }
  applyMigrations()
  const app = startApp()
  const stop = () => app.kill("SIGTERM")
  for (const signal of SHUTDOWN_SIGNALS) {
    process.once(signal, stop)
  }
  app.once("exit", (exitCode) => {
    process.exitCode ??= exitCode ?? 1
  })
  if (!options.seed) {
    return
  }
  try {
    await waitUntilReady(new URL("/healthz", seedOrigin), app)
    app.once("exit", await serveSeedPluginServers())
    await runSeed()
    write(`The seeded app keeps running at ${seedOrigin.origin}.`)
  } catch (error) {
    process.exitCode = 1
    stop()
    throw error
  }
}

try {
  await run()
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`
  )
  process.exitCode = 1
}
