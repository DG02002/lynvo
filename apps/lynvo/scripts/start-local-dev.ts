import { spawn, spawnSync } from "node:child_process"
import type { ChildProcess } from "node:child_process"
import { once } from "node:events"
import path from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { parseArgs } from "node:util"

import { readLocalAppOrigin } from "./local-origin.ts"
import { SEED_PLUGIN_SERVERS } from "./seed-plugin-servers.ts"

const DATABASE_ID = "73b57c79-ae21-4da3-b531-0966a21041c1"
const DEFAULT_PORT = "5173"
const READINESS_TIMEOUT_MS = 120_000
const READINESS_INTERVAL_MS = 250
const SHUTDOWN_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const

const appDirectory = path.resolve(import.meta.dirname, "..")
const pluginServerDirectory = path.resolve(
  appDirectory,
  "../lynvo-plugin-server"
)

const { values: options } = parseArgs({
  options: {
    port: { type: "string", default: DEFAULT_PORT },
    host: { type: "boolean", default: false },
    seed: { type: "boolean", default: false },
    "no-auth": { type: "boolean", default: false },
    "no-usage": { type: "boolean", default: false },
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

const children = new Set<ChildProcess>()

const start = (
  directory: string,
  viteArguments: ReadonlyArray<string>,
  environment: Readonly<Record<string, string>>
): ChildProcess => {
  const child = spawn(
    process.execPath,
    [
      path.join(directory, "node_modules/vite/bin/vite.js"),
      "dev",
      "--strictPort",
      ...viteArguments,
    ],
    {
      cwd: directory,
      env: { ...process.env, ...environment },
      stdio: ["ignore", "inherit", "inherit"],
    }
  )
  children.add(child)
  child.once("exit", () => children.delete(child))
  return child
}

const stopChildren = async (): Promise<void> => {
  const running = [...children]
  await Promise.all(
    running.map(async (child) => {
      const exited = once(child, "exit")
      child.kill("SIGTERM")
      await exited
    })
  )
}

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

const startSeedPluginServers = async (): Promise<void> => {
  await Array.fromAsync(SEED_PLUGIN_SERVERS, async ({ url, displayName }) => {
    const server = start(
      pluginServerDirectory,
      ["--bypass-lock", "--port", new URL(url).port],
      {
        DOCS_SEED_PROXY_FIXTURE: "true",
        PLUGIN_SERVER_DISPLAY_NAME: displayName,
      }
    )
    await waitUntilReady(new URL("/manifest", url), server)
  })
}

const runSeed = async (): Promise<void> => {
  const seed = spawn(process.execPath, ["scripts/seed.ts", "docs"], {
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
  const seedOrigin = readLocalAppOrigin()
  if (options.seed && (seedOrigin.port || "80") !== options.port) {
    throw new Error(
      `The seed writes to ${seedOrigin.origin}. Set LYNVO_SEED_ORIGIN to http://localhost:${options.port}, or drop --port.`
    )
  }
  applyMigrations()
  const app = start(
    appDirectory,
    ["--port", options.port, ...(options.host ? ["--host"] : [])],
    {
      LYNVO_NO_AUTH: String(options["no-auth"] || options.seed),
      DISABLE_USAGE_LIMITS: options["no-usage"] ? "true" : "",
    }
  )
  app.once("exit", (exitCode) => {
    process.exitCode = exitCode ?? 1
    void stopChildren()
  })
  for (const signal of SHUTDOWN_SIGNALS) {
    process.once(signal, () => void stopChildren())
  }
  if (options.seed) {
    await waitUntilReady(new URL("/healthz", seedOrigin), app)
    await startSeedPluginServers()
    await runSeed()
    write(`The seeded app keeps running at ${seedOrigin.origin}.`)
  }
}

try {
  await run()
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`
  )
  process.exitCode = 1
  await stopChildren()
}
