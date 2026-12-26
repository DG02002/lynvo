import type { Plugin } from "vite"

const INTERVAL_MS = 60_000
const REQUEST_TIMEOUT_MS = 30_000
const SCHEDULED_PATH =
  "/cdn-cgi/local/explorer/api/local/scheduled?worker=lynvo"

export const localCron = (): Plugin => ({
  name: "lynvo-local-cron",
  apply: "serve",
  configureServer(server) {
    const { httpServer, config } = server
    if (!httpServer) {
      return
    }
    const shutdown = new AbortController()
    let isRunning = false
    const runScheduled = async (): Promise<void> => {
      const origin = server.resolvedUrls?.local[0]
      if (!origin || isRunning) {
        return
      }
      isRunning = true
      try {
        const response = await fetch(new URL(SCHEDULED_PATH, origin), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cron: "9 * * * *" }),
          signal: AbortSignal.any([
            shutdown.signal,
            AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          ]),
        })
        await response.body?.cancel()
        if (!response.ok) {
          config.logger.warn(`Local cron returned HTTP ${response.status}`)
        }
      } catch (error) {
        if (!shutdown.signal.aborted) {
          config.logger.error(`Local cron failed: ${String(error)}`)
        }
      } finally {
        isRunning = false
      }
    }
    const interval = setInterval(() => void runScheduled(), INTERVAL_MS)
    interval.unref()
    httpServer.once("close", () => {
      clearInterval(interval)
      shutdown.abort()
    })
  },
})
