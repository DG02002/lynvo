import { spawn, spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { constants as osConstants } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import {
  DOCS_SEED_PLUGIN_SERVER_FIXTURES,
  DOCS_SEED_PRIMARY_PLUGIN_SERVER_FIXTURE,
} from "./docs-seed-fixtures.mjs"
import { readSeedAppOrigin } from "./local-origin.mjs"

// The docs scenario is the only scenario registered in scripts/seed.ts today.
const SEED_SCENARIO_NAME = "docs"
const DEFAULT_DEV_SERVER_PORT = "5173"
// The unauthenticated /manifest route reports this pluginServerId; it identifies
// the Lynvo Plugin Server on the fixture port.
const SEED_MANIFEST_MARKER = "dev.lynvo.plugin-server"
const READINESS_TIMEOUT_MS = 120_000
const READINESS_INTERVAL_MS = 500
const READINESS_REQUEST_TIMEOUT_MS = 5_000
const MAXIMUM_PROBE_BODY_BYTES = 256 * 1024
const require = createRequire(import.meta.url)

const resolvePackageBin = (packageName, binName, packageRequire = require) => {
  const manifestPath = packageRequire.resolve(`${packageName}/package.json`)
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))
  const executable = manifest.bin?.[binName]
  if (!executable) {
    throw new Error(
      `Could not resolve the ${binName} command from ${packageName}.`
    )
  }
  return join(dirname(manifestPath), executable)
}

export const resolvePluginServerWranglerCliPath = () => {
  const pluginServerPackageJsonPath = fileURLToPath(
    new URL("../../lynvo-plugin-server/package.json", import.meta.url)
  )
  const pluginServerRequire = createRequire(pluginServerPackageJsonPath)
  return resolvePackageBin("wrangler", "wrangler", pluginServerRequire)
}

const resolveSingleCommandPackageBin = (packageName) => {
  const manifestPath = require.resolve(`${packageName}/package.json`)
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))
  return join(dirname(manifestPath), manifest.bin)
}

const getAppPackageDirectory = () =>
  fileURLToPath(new URL("../", import.meta.url))

const fixturePort = (fixture) => new URL(fixture.url).port

// A readiness failure that retrying cannot fix, such as the dev server exiting
// or a foreign service holding the fixture Worker port.
class ReadinessAbortError extends Error {}

const writeMessage = (text) => {
  process.stdout.write(`${text}\n`)
}

const writeFailure = (text) => {
  process.stderr.write(`${text}\n`)
}

const delay = (milliseconds) =>
  new Promise((resolve) => {
    setTimeout(resolve, milliseconds)
  })

const rawArguments = process.argv.slice(2)
const isNoUsageEnabled =
  rawArguments.includes("--no-usage") ||
  rawArguments.includes("--disable-usage")
const seedArgumentIndex = rawArguments.indexOf("--seed")
const isSeedEnabled = seedArgumentIndex !== -1
// The seed CLI signs in as the fixed development account, so seeding implies --no-auth.
const isNoAuthEnabled = rawArguments.includes("--no-auth") || isSeedEnabled

const filteredArguments = rawArguments.filter(
  (argument) =>
    argument !== "--no-usage" &&
    argument !== "--disable-usage" &&
    argument !== "--no-auth" &&
    argument !== "--seed"
)

if (isSeedEnabled) {
  // The seed CLI writes to the seed app origin, so a silent port shift must
  // fail loudly instead of pointing the seed at the wrong server.
  filteredArguments.push("--strictPort")
}

const devEnvironment = {
  ...process.env,
  CLOUDFLARE_ENV: "local",
}
if (isNoUsageEnabled) {
  devEnvironment.DISABLE_USAGE_LIMITS = "true"
}
if (isNoAuthEnabled) {
  devEnvironment.LYNVO_NO_AUTH = "true"
}

const readBodyPrefix = async (body, maximumBytes) => {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let text = ""
  let receivedBytes = 0
  for (;;) {
    // SAFETY: The cap counts accumulated bytes, so each read must settle before the next.
    // oxlint-disable-next-line eslint/no-await-in-loop
    const { done, value } = await reader.read()
    if (done) {
      return text
    }
    receivedBytes += value.byteLength
    text += decoder.decode(value, { stream: true })
    if (receivedBytes >= maximumBytes) {
      // Both probed pages place their marker near the start, so the truncated
      // prefix still carries the marker the probes search for.
      // SAFETY: Cancelling releases the connection without reading further.
      // oxlint-disable-next-line eslint/no-await-in-loop
      await reader.cancel()
      return text
    }
  }
}

const appReadinessProbe = (appOrigin) => async () => {
  const response = await fetch(new URL("/", appOrigin), {
    headers: { Accept: "text/html" },
    signal: AbortSignal.timeout(READINESS_REQUEST_TIMEOUT_MS),
    cache: "no-store",
  })
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    return false
  }
  // The seed CLI reads its CSRF credential from this page, so the meta tag
  // proves the app can serve the seed's first request.
  const html = await readBodyPrefix(response.body, MAXIMUM_PROBE_BODY_BYTES)
  return html.includes('name="csrf-token"')
}

export const createSeedFixtureWorkerProbe =
  ({
    fetchFunction = fetch,
    manifestUrl = new URL(
      "/manifest",
      DOCS_SEED_PRIMARY_PLUGIN_SERVER_FIXTURE.url
    ),
  } = {}) =>
  async () => {
    let response
    try {
      response = await fetchFunction(manifestUrl, {
        signal: AbortSignal.timeout(READINESS_REQUEST_TIMEOUT_MS),
      })
    } catch {
      // Nothing is listening on the seeding Plugin Server port yet.
      return false
    }
    let manifest = ""
    if (response.ok && response.body) {
      manifest = await readBodyPrefix(response.body, MAXIMUM_PROBE_BODY_BYTES)
    } else {
      await response.body?.cancel()
    }
    if (manifest.includes(SEED_MANIFEST_MARKER)) {
      return true
    }
    // The same failure covers a foreign service and a genuine Lynvo Plugin
    // Server whose manifest failed protocol validation, so the message must not
    // claim which one holds the port.
    throw new ReadinessAbortError(
      `Port ${manifestUrl.port} did not serve the Lynvo Plugin Server manifest. Free the port or restart the Lynvo Plugin Server on it, then rerun \`pnpm dev --seed\`.`
    )
  }

const seedFixtureWorkerProbe = createSeedFixtureWorkerProbe()

export const waitForLocalServer = async ({
  label,
  origin,
  probe,
  timeoutHint,
  timeoutMs = READINESS_TIMEOUT_MS,
}) => {
  const deadline = Date.now() + timeoutMs
  let lastFailure
  for (;;) {
    try {
      // SAFETY: Every probe must settle before the next attempt is scheduled.
      // oxlint-disable-next-line eslint/no-await-in-loop
      if (await probe()) {
        return
      }
    } catch (error) {
      if (error instanceof ReadinessAbortError) {
        throw error
      }
      // Retried until the deadline below, which reports this failure as its cause.
      lastFailure = error
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `${label} was not ready at ${origin} within ${timeoutMs / 1000} seconds.${timeoutHint ? ` ${timeoutHint}` : ""}`,
        { cause: lastFailure }
      )
    }
    // SAFETY: The retry delay must pass before the next probe starts.
    // oxlint-disable-next-line eslint/no-await-in-loop
    await delay(READINESS_INTERVAL_MS)
  }
}

// `pnpm dev` builds the workspace protocol package before invoking this
// launcher. The fixture Workers run the Plugin Server's own wrangler from its
// package directory, as `pnpm --filter ... exec` would, but stay in the
// launcher's process group: Ctrl-C in a terminal signals that group, and when
// pnpm runs without a terminal its watchdog ends the group if pnpm is killed.
// A Worker in a group of its own outlived both.
const spawnSeedFixtureWorker = (fixtureWorker) => {
  const pluginServerWranglerCliPath = resolvePluginServerWranglerCliPath()
  return spawn(
    process.execPath,
    [
      pluginServerWranglerCliPath,
      "dev",
      "--config",
      "wrangler.jsonc",
      "--env",
      "local",
      "--port",
      fixturePort(fixtureWorker),
      "--var",
      "DOCS_SEED_PROXY_FIXTURE:true",
      "--var",
      `PLUGIN_SERVER_DISPLAY_NAME:${fixtureWorker.displayName}`,
    ],
    {
      cwd: fileURLToPath(
        new URL("../../lynvo-plugin-server/", import.meta.url)
      ),
      // Without terminal input, wrangler skips its hotkeys. They put the
      // terminal in raw mode, where Ctrl-C reaches one wrangler as a keypress
      // instead of signalling the app and every other Worker.
      stdio: ["ignore", "inherit", "inherit"],
    }
  )
}

const signalSeedFixtureWorker = (fixtureProcess, signal) => {
  try {
    // wrangler dev handles SIGINT like Ctrl-C and stops its workerd children.
    process.kill(fixtureProcess.pid, signal)
  } catch {
    // The fixture Worker already exited.
  }
}

const stopSeedFixtureWorker = (fixtureProcess) => {
  signalSeedFixtureWorker(fixtureProcess, "SIGINT")
}

const FIXTURE_STOP_TIMEOUT_MS = 15_000

// wrangler prints its own shutdown output, so a pending failure message must
// wait for the teardown to finish. Otherwise that output lands after the
// failure and reads like the dev session crashed on its own.
const stopSeedFixtureWorkerAndWait = async (fixtureProcess) => {
  if (fixtureProcess.exitCode !== null || fixtureProcess.signalCode !== null) {
    return
  }
  stopSeedFixtureWorker(fixtureProcess)
  const didExit = await waitForProcessExit(
    fixtureProcess,
    FIXTURE_STOP_TIMEOUT_MS
  )
  if (didExit) {
    return
  }
  signalSeedFixtureWorker(fixtureProcess, "SIGKILL")
  await waitForProcessExit(fixtureProcess, FIXTURE_STOP_TIMEOUT_MS)
}

const waitForProcessExit = (childProcess, timeoutMs) =>
  new Promise((resolve) => {
    const exitListener = () => {
      clearTimeout(timeout)
      resolve(true)
    }
    const timeout = setTimeout(() => {
      childProcess.removeListener("exit", exitListener)
      resolve(false)
    }, timeoutMs)
    childProcess.once("exit", exitListener)
  })

const runSeedProcess = async () => {
  const appPackageDirectory = getAppPackageDirectory()
  const tsxCliPath = resolveSingleCommandPackageBin("tsx")
  const seedProcess = spawn(
    process.execPath,
    [tsxCliPath, "scripts/seed.ts", SEED_SCENARIO_NAME],
    { cwd: appPackageDirectory, stdio: "inherit" }
  )
  return await new Promise((resolve) => {
    seedProcess.once("error", (error) => resolve({ error }))
    seedProcess.once("exit", (exitCode, signal) =>
      resolve({ exitCode, signal })
    )
  })
}

const readDevServerPort = () => {
  const portArgumentIndex = rawArguments.findIndex(
    (argument) => argument === "--port" || argument.startsWith("--port=")
  )
  if (portArgumentIndex === -1) {
    return DEFAULT_DEV_SERVER_PORT
  }
  const argument = rawArguments[portArgumentIndex]
  return argument === "--port"
    ? (rawArguments[portArgumentIndex + 1] ?? DEFAULT_DEV_SERVER_PORT)
    : argument.slice("--port=".length) || DEFAULT_DEV_SERVER_PORT
}

const readSeedStartup = () => {
  if (!isSeedEnabled) {
    return {}
  }
  const valueArgument = rawArguments[seedArgumentIndex + 1]
  if (valueArgument !== undefined && !valueArgument.startsWith("-")) {
    return {
      error:
        "`--seed` takes no value; the docs scenario runs automatically. Usage: pnpm dev --seed",
    }
  }
  let appOrigin
  try {
    appOrigin = readSeedAppOrigin(
      process.env,
      "LYNVO_SEED_ORIGIN must be a local HTTP origin such as http://localhost:5173."
    )
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
  const devServerPort = readDevServerPort()
  if (appOrigin.port !== devServerPort) {
    return {
      error: `The seed writes to ${appOrigin.origin}, but the dev server will use port ${devServerPort}. Set LYNVO_SEED_ORIGIN to http://localhost:${devServerPort} or drop --port.`,
    }
  }
  return { appOrigin }
}

const createDevProcessGuardedProbe =
  (devProcess, probe, isShuttingDown = () => false) =>
  async () => {
    if (isShuttingDown()) {
      throw new ReadinessAbortError("The dev session is shutting down.")
    }
    if (devProcess.exitCode !== null || devProcess.signalCode !== null) {
      throw new ReadinessAbortError(
        "The app dev server exited before seeding could begin."
      )
    }
    return await probe()
  }

const waitForAppReadiness = async (appOrigin, devProcess, isShuttingDown) => {
  await waitForLocalServer({
    label: "The app dev server",
    origin: appOrigin.origin,
    probe: createDevProcessGuardedProbe(
      devProcess,
      appReadinessProbe(appOrigin),
      isShuttingDown
    ),
    timeoutHint:
      appOrigin.hostname === "localhost"
        ? undefined
        : `If the dev server listens on another loopback address, set LYNVO_SEED_ORIGIN to http://localhost:${appOrigin.port}.`,
  })
}

// Concurrent wrangler startups of the same Worker race inside workerd and die
// with a bind error, so each fixture Worker must be ready before the next one
// starts.
export const startSeedFixtureWorker = async ({
  fixtureWorker,
  devProcess,
  onSpawnedWorker,
  isShuttingDown = () => false,
  probeFactory = createSeedFixtureWorkerProbe,
  spawnWorker = spawnSeedFixtureWorker,
}) => {
  const assertSessionCanStartWorker = () => {
    if (isShuttingDown()) {
      throw new ReadinessAbortError("The dev session is shutting down.")
    }
    if (devProcess.exitCode !== null || devProcess.signalCode !== null) {
      throw new ReadinessAbortError(
        "The app dev server exited before fixture startup."
      )
    }
  }
  assertSessionCanStartWorker()
  const probe = probeFactory({
    manifestUrl: new URL("/manifest", fixtureWorker.url),
  })
  const isAlreadyRunning = await probe()
  // The readiness probe can settle after Ctrl-C. Check synchronously before
  // spawning so shutdown cannot leave a fixture Worker behind.
  assertSessionCanStartWorker()
  if (isAlreadyRunning) {
    writeMessage(
      `Reusing the seeding Plugin Server already running at ${fixtureWorker.url}.`
    )
    return undefined
  }
  const workerProcess = spawnWorker(fixtureWorker)
  const spawnedWorker = {
    process: workerProcess,
    probe,
    port: fixturePort(fixtureWorker),
  }
  onSpawnedWorker(spawnedWorker)
  await waitForLocalServer({
    label: "The seeding Plugin Server",
    origin: fixtureWorker.url,
    probe: createDevProcessGuardedProbe(devProcess, probe, isShuttingDown),
  })
  return spawnedWorker
}

export const writeSpawnedWorkerExitNotice = async (
  fixtureProcess,
  {
    probe = seedFixtureWorkerProbe,
    port = fixturePort(DOCS_SEED_PRIMARY_PLUGIN_SERVER_FIXTURE),
    write = writeMessage,
  } = {}
) => {
  if (
    !fixtureProcess ||
    (fixtureProcess.exitCode === null && fixtureProcess.signalCode === null)
  ) {
    return
  }
  // A re-probe separates the port race from an unrelated Worker crash; the
  // notice must not assert the race without confirming another server holds
  // the port.
  let servedByAnotherWorker = false
  try {
    servedByAnotherWorker = await probe()
  } catch {
    // The notice must not fail a successful seed; an unknown port state
    // reports the plain exit.
  }
  write(
    servedByAnotherWorker
      ? `The spawned seeding Plugin Server exited; the seed ran against another Lynvo Plugin Server already serving port ${port}, which stays running.`
      : "The spawned seeding Plugin Server is no longer running."
  )
}

const stopSeedFixtureWorkers = async (spawnedWorkers) => {
  for (const worker of spawnedWorkers) {
    // SAFETY: Each fixture Worker must exit before the next is signalled so their teardown output cannot interleave.
    // oxlint-disable-next-line eslint/no-await-in-loop
    await stopSeedFixtureWorkerAndWait(worker.process)
  }
}

const startSeedFixtureWorkers = async ({
  devProcess,
  startFixtureWorker,
  spawnedWorkers,
  isShuttingDown,
}) => {
  for (const fixtureWorker of DOCS_SEED_PLUGIN_SERVER_FIXTURES) {
    if (isShuttingDown()) {
      throw new ReadinessAbortError("The dev session is shutting down.")
    }
    // SAFETY: Fixture Workers start one at a time so a slow wrangler startup cannot collide with the next one.
    // oxlint-disable-next-line eslint/no-await-in-loop
    await startFixtureWorker({
      fixtureWorker,
      devProcess,
      onSpawnedWorker: (worker) => spawnedWorkers.push(worker),
      isShuttingDown,
    })
  }
}

export const seedLocalDevelopmentEnvironment = async (
  appOrigin,
  devProcess,
  {
    waitForApp = waitForAppReadiness,
    startFixtureWorker = startSeedFixtureWorker,
    runSeed = runSeedProcess,
    stopWorkers = stopSeedFixtureWorkers,
    write = writeMessage,
    spawnedWorkers = [],
    isShuttingDown = () => false,
  } = {}
) => {
  const stopSpawnedWorkers = () => {
    for (const worker of spawnedWorkers) {
      stopSeedFixtureWorker(worker.process)
    }
  }
  devProcess.on("exit", stopSpawnedWorkers)

  try {
    await waitForApp(appOrigin, devProcess, isShuttingDown)
    await startSeedFixtureWorkers({
      devProcess,
      startFixtureWorker,
      spawnedWorkers,
      isShuttingDown,
    })
    const seedResult = await runSeed()
    if (seedResult.error) {
      throw seedResult.error
    }
    if (seedResult.signal) {
      throw new Error(`The seed CLI was terminated by ${seedResult.signal}.`)
    }
    if (seedResult.exitCode !== 0) {
      throw new Error(
        `The seed CLI exited with code ${seedResult.exitCode ?? 1}.`
      )
    }
    // Prints only when a fixture Worker died during seeding, such as when
    // another Lynvo Plugin Server already held its port; the healthy workers
    // keep serving the dev session below.
    for (const worker of spawnedWorkers) {
      // SAFETY: Each exit notice probe settles before the next worker's notice is written.
      // oxlint-disable-next-line eslint/no-await-in-loop
      await writeSpawnedWorkerExitNotice(worker.process, {
        probe: worker.probe,
        port: worker.port,
      })
    }
    write(
      `Seeded the local development environment. The app keeps running at ${appOrigin.origin}, and the seeding Plugin Servers keep running on ${DOCS_SEED_PLUGIN_SERVER_FIXTURES.map(fixturePort).join(", ")} until the dev server exits.`
    )
  } catch (cause) {
    // A failed seed stops only Workers this launcher spawned, so a retry after
    // fixing the failure starts from a clean port state.
    if (!isShuttingDown()) {
      await stopWorkers(spawnedWorkers)
    }
    throw cause
  }
}

const SHUTDOWN_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"]

// Handling the signal lets this launcher stop the app and every fixture
// Worker it spawned before Node exits.
const stopEverythingOnSignal = (devProcess, spawnedWorkers) => {
  let shutdown
  const handleSignal = (signal) => {
    if (shutdown) {
      return
    }
    writeMessage(
      spawnedWorkers.length > 0
        ? "Stopping the app and fixture Plugin Servers…"
        : "Stopping the app…"
    )
    if (devProcess.exitCode === null && devProcess.signalCode === null) {
      devProcess.kill(signal)
    }
    shutdown = Promise.all([
      stopSeedFixtureWorkers(spawnedWorkers),
      devProcess.exitCode === null && devProcess.signalCode === null
        ? waitForProcessExit(devProcess, FIXTURE_STOP_TIMEOUT_MS)
        : undefined,
    ]).then(() => {
      process.exit(128 + osConstants.signals[signal])
    })
  }
  for (const signal of SHUTDOWN_SIGNALS) {
    process.on(signal, handleSignal)
  }
  return () => shutdown !== undefined
}

const runLauncher = () => {
  const seedStartup = readSeedStartup()

  if (seedStartup.error) {
    writeFailure(`Error: ${seedStartup.error}`)
    process.exitCode = 1
  } else {
    const appPackageDirectory = getAppPackageDirectory()
    const wranglerCliPath = resolvePackageBin("wrangler", "wrangler")
    const reactRouterCliPath = resolvePackageBin(
      "@react-router/dev",
      "react-router"
    )
    const migrationProcess = spawnSync(
      process.execPath,
      [
        wranglerCliPath,
        "d1",
        "migrations",
        "apply",
        "DB",
        "--local",
        "--env",
        "local",
      ],
      {
        stdio: "inherit",
        env: { ...process.env, CI: "1" },
        cwd: appPackageDirectory,
      }
    )

    if (migrationProcess.status !== 0) {
      process.exitCode = migrationProcess.status ?? 1
    } else {
      const devProcess = spawn(
        process.execPath,
        [reactRouterCliPath, "dev", ...filteredArguments],
        { stdio: "inherit", env: devEnvironment, cwd: appPackageDirectory }
      )
      const spawnedWorkers = []
      const isShuttingDown = stopEverythingOnSignal(devProcess, spawnedWorkers)

      if (isSeedEnabled) {
        seedLocalDevelopmentEnvironment(seedStartup.appOrigin, devProcess, {
          spawnedWorkers,
          isShuttingDown,
        }).catch((cause) => {
          if (isShuttingDown()) {
            return
          }
          writeFailure(
            `Seeding failed: ${cause instanceof Error ? cause.message : String(cause)}`
          )
          writeFailure(
            "The app keeps running. Resolve the issue and restart with `pnpm dev --seed`."
          )
        })
      }

      devProcess.on("exit", (exitCode, signal) => {
        if (isShuttingDown()) {
          return
        }
        if (signal) {
          process.kill(process.pid, signal)
          return
        }

        process.exitCode = exitCode ?? 1
      })
    }
  }
}

const [invokedFile] = process.argv.slice(1)
if (
  invokedFile &&
  import.meta.url.startsWith("file:") &&
  fileURLToPath(import.meta.url) === invokedFile
) {
  runLauncher()
}
