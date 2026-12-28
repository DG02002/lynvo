import { stripVTControlCharacters, styleText } from "node:util"

import { flag, numeric, optional, struct, text } from "./decoder.js"

interface DevLogger {
  info(message: string, options?: object): void
  warn(message: string, options?: object): void
  error(message: string, options?: object): void
}

const GROUP_WINDOW_MS = 200
const SLOW_MS = 800

const eventSchema = struct({
  event: text,
  service: text,
  route: text,
  ts: text,
  status: numeric,
  durationMs: numeric,
  ok: flag,
  method: optional(text),
  errorMessage: optional(text),
  errorCode: optional(text),
  playbackProblem: optional(text),
})

type LoggedEvent = typeof eventSchema.Type

interface EventGroup {
  readonly event: LoggedEvent
  readonly count: number
  readonly slowestMs: number
}

const parseEvent = (message: string): LoggedEvent | undefined => {
  if (!message.startsWith('{"event":')) {
    return undefined
  }
  try {
    const decoded = eventSchema.decode(JSON.parse(message))
    return decoded.ok ? decoded.success : undefined
  } catch {
    return undefined
  }
}

const describeOutcome = ({ event, ok, status }: LoggedEvent): string => {
  const label = ok && status < 400 ? "ok" : "failed"
  const outcome = event === "http.request" ? String(status) : label
  if (label === "ok") {
    return styleText("green", outcome)
  }
  return styleText(ok ? "yellow" : "red", outcome)
}

const describeDuration = (milliseconds: number): string => {
  const label =
    milliseconds < 1000
      ? `${milliseconds}ms`
      : `${(milliseconds / 1000).toFixed(1)}s`
  return styleText(milliseconds < SLOW_MS ? "dim" : "yellow", label)
}

const describeAction = ({ event, method, route }: LoggedEvent): string => {
  if (event === "http.request") {
    return method ? `${method.padEnd(6)} ${route}` : route
  }
  return event === "cron.run" ? `cron ${route}` : route
}

const describeReason = ({
  errorMessage,
  errorCode,
  playbackProblem,
}: LoggedEvent): string => {
  const reason = errorMessage ?? errorCode ?? playbackProblem
  return reason
    ? `\n  ${styleText("red", `↳ ${stripVTControlCharacters(reason)}`)}`
    : ""
}

const describeGroup = ({ event, count, slowestMs }: EventGroup): string =>
  [
    styleText("dim", new Date(event.ts).toLocaleTimeString()),
    styleText("cyan", `[${event.service}]`),
    describeOutcome(event),
    describeAction(event),
    ...(count > 1 ? [styleText("yellow", `×${count}, slowest`)] : []),
    describeDuration(slowestMs),
  ].join(" ") + describeReason(event)

const isJsonWanted = (): boolean => {
  const { AI_AGENT, DEV_LOGS } = process.env
  return DEV_LOGS
    ? DEV_LOGS === "json"
    : Boolean(AI_AGENT) || !process.stdout.isTTY
}

export const createDevLogger = <Logger extends DevLogger>(
  logger: Logger
): Logger => {
  if (isJsonWanted()) {
    return logger
  }
  const info = logger.info.bind(logger)
  const warn = logger.warn.bind(logger)
  const error = logger.error.bind(logger)
  const groups = new Map<string, EventGroup>()
  let timer: NodeJS.Timeout | undefined
  const flush = (): void => {
    clearTimeout(timer)
    for (const group of groups.values()) {
      info(describeGroup(group))
    }
    groups.clear()
  }
  const add = (event: LoggedEvent): void => {
    const key = [
      event.service,
      describeOutcome(event),
      describeAction(event),
      describeReason(event),
    ].join(" ")
    const group = groups.get(key)
    groups.set(key, {
      event,
      count: (group?.count ?? 0) + 1,
      slowestMs: Math.max(group?.slowestMs ?? 0, event.durationMs),
    })
    clearTimeout(timer)
    timer = setTimeout(flush, GROUP_WINDOW_MS)
  }
  logger.info = (message, options) => {
    const event = parseEvent(message)
    if (event) {
      add(event)
      return
    }
    flush()
    info(message, options)
  }
  logger.warn = (message, options) => {
    flush()
    warn(message, options)
  }
  logger.error = (message, options) => {
    flush()
    error(message, options)
  }
  return logger
}
