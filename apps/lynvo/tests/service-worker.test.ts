import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"

import { it, expect, vi } from "vitest"
const origin = "https://lynvo.example"
const script = readFileSync(new URL("../sw.js", import.meta.url), "utf8")
const worker = (onLine: boolean) => {
  const handlers = new Map<string, (event: object) => void>()
  const self = {
    location: { origin },
    addEventListener: (name: string, handler: (event: object) => void) =>
      handlers.set(name, handler),
  }
  runInNewContext(script, {
    self,
    navigator: { onLine },
    __PRECACHE__: [],
    URL,
    Response,
    caches: { open: async () => ({}), keys: async () => [] },
  })
  return handlers
}
it("leaves online shares alone and redirects offline form posts", async () => {
  const request = new Request(origin + "/api/share", {
    method: "POST",
    body: new URLSearchParams({ text: "Watch https://example.com/film!" }),
  })
  const respondWith = vi.fn<(response: Promise<Response>) => void>()
  worker(true).get("fetch")?.({ request, respondWith })
  expect(respondWith).not.toHaveBeenCalled()
  worker(false).get("fetch")?.({ request, respondWith })
  const result = await respondWith.mock.calls[0][0]
  expect(result.status).toBe(303)
  expect(result.headers.get("Location")).toBe(
    origin + "/save#share=" + encodeURIComponent("https://example.com/film")
  )
})
it("registers the current cache when static routes are supported", async () => {
  const pending: Array<Promise<void>> = []
  const waitUntil = (promise: Promise<void>) => pending.push(promise)
  const addRoutes = vi.fn().mockResolvedValue(undefined)
  worker(true).get("install")?.({ waitUntil, addRoutes })
  worker(true).get("install")?.({ waitUntil })
  await Promise.all(pending)
  expect(addRoutes).toHaveBeenCalledWith(
    expect.arrayContaining([
      {
        condition: { urlPattern: "/assets/*", requestMethod: "GET" },
        source: { cacheName: "lynvo-shell-__BUILD_ID__" },
      },
    ])
  )
})
