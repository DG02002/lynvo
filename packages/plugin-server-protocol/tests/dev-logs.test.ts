import { stripVTControlCharacters } from "node:util"

import { afterEach, expect, it, vi } from "vitest"

import { createDevLogger } from "../src/dev-logs.js"

const event = (fields: object = {}): string =>
  JSON.stringify({
    event: "http.request",
    requestId: "a",
    service: "lynvo",
    route: "/api/data/links",
    ts: "2026-12-27T09:33:04.513Z",
    status: 200,
    durationMs: 15,
    ok: true,
    method: "GET",
    ...fields,
  })

const openLogger = (format: string) => {
  vi.stubEnv("DEV_LOGS", format)
  const written = Promise.withResolvers<void>()
  const lines: Array<string> = []
  const write = (message: string) => {
    written.resolve()
    lines.push(stripVTControlCharacters(message))
  }
  const logger = createDevLogger({ info: write, warn: write, error: write })
  const withoutTime = () =>
    lines.map((line) => line.replace(/^\d+:\d+:\d+(?:\s[AP]M)? /, ""))
  return { logger, withoutTime, written: written.promise }
}

afterEach(() => {
  vi.unstubAllEnvs()
})

it("shows requests as short lines and joins repeated ones", () => {
  const { logger, withoutTime } = openLogger("readable")
  logger.info(event())
  logger.info(event({ method: "POST", status: 404 }))
  logger.info(event({ durationMs: 1240 }))
  logger.info("ready")
  expect(withoutTime()).toEqual([
    "[lynvo] 200 GET    /api/data/links ×2, slowest 1.2s",
    "[lynvo] 404 POST   /api/data/links 15ms",
    "ready",
  ])
})

it("shows a single request shortly after it ends", async () => {
  const { logger, withoutTime, written } = openLogger("readable")
  logger.info(event())
  await written
  expect(withoutTime()).toEqual(["[lynvo] 200 GET    /api/data/links 15ms"])
})

it("shows why background work failed", () => {
  const { logger, withoutTime } = openLogger("readable")
  logger.info(
    event({
      event: "rpc.call",
      route: "extract-link",
      ok: false,
      errorCode: "SOURCE_NOT_FOUND",
    })
  )
  logger.error("later")
  expect(withoutTime()).toEqual([
    "[lynvo] failed extract-link 15ms\n  ↳ SOURCE_NOT_FOUND",
    "later",
  ])
})

it("leaves every line as it is for agents", () => {
  const { logger, withoutTime } = openLogger("json")
  logger.info(event())
  logger.info(event())
  expect(withoutTime()).toEqual([event(), event()])
})

it("leaves other JSON as it is", () => {
  const { logger, withoutTime } = openLogger("readable")
  logger.info('{"event":"other"}')
  logger.info('{"event":broken')
  expect(withoutTime()).toEqual(['{"event":"other"}', '{"event":broken'])
})
