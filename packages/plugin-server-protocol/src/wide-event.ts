import { AsyncLocalStorage } from "node:async_hooks"

export interface WideEventSeed {
  event: "http.request" | "rpc.call" | "cron.run" | "do.alarm"
  requestId: string
  service: string
  route: string
  versionId?: string
  versionTag?: string
}

type EventValue =
  | string
  | boolean
  | number
  | null
  | undefined
  | ReadonlyArray<EventValue>
  | { readonly [key: string]: EventValue }

export interface WideEvent extends WideEventSeed {
  ts: string
  status: number
  durationMs: number
  ok: boolean
  [key: string]: EventValue
}

const SLOW_MS = 800
const storage = new AsyncLocalStorage<WideEvent>()

export const enrichEvent = (fields: Record<string, EventValue>): void => {
  const current = storage.getStore()
  if (current) {
    Object.assign(current, fields)
  }
}

export const withWideEvent = <T>(
  seed: WideEventSeed,
  {
    sampleRate,
    shouldKeep,
  }: { sampleRate: number; shouldKeep?: (event: WideEvent) => boolean },
  run: () => Promise<T>
): Promise<T> => {
  const start = Date.now()
  const event: WideEvent = {
    ...seed,
    ts: new Date(start).toISOString(),
    status: 200,
    durationMs: 0,
    ok: true,
  }
  return storage.run(event, async () => {
    try {
      const result = await run()
      if (
        result &&
        typeof result === "object" &&
        "status" in result &&
        typeof result.status === "number" &&
        Object.prototype.toString.call(result) === "[object Response]"
      ) {
        event.status = result.status
      }
      event.ok = event.ok && event.status < 500
      return result
    } catch (error) {
      event.ok = false
      event.status = 500
      event.errorMessage = Error.isError(error) ? error.message : String(error)
      throw error
    } finally {
      event.durationMs = Date.now() - start
      if (
        !event.ok ||
        event.status >= 400 ||
        event.durationMs >= SLOW_MS ||
        shouldKeep?.(event) ||
        Math.random() < sampleRate
      ) {
        console.log(JSON.stringify(event))
      }
    }
  })
}
