import { env, exports } from "cloudflare:workers"
import { afterEach, expect, it, vi } from "vitest"

import {
  BHADOO_REVERSE_ENVELOPE_PREFIX_CHARACTER_COUNT,
  BHADOO_REVERSE_ENVELOPE_SUFFIX_CHARACTER_COUNT,
} from "../src/constants"
import { findLynvoPlugin } from "../src/plugin-catalog"
import { extractBhadooGoogleDriveIndex } from "../src/sources/bhadoo-google-drive-index"

afterEach(() => vi.unstubAllGlobals())

const page = (index: number, nextPageToken: string | null) => ({
  curPageIndex: index,
  nextPageToken,
  data: {
    files: [
      { id: `id-${index}`, name: `S01E0${index}.mkv`, mimeType: "video/x" },
    ],
  },
})

const envelope = (value: object): string =>
  [
    "x".repeat(BHADOO_REVERSE_ENVELOPE_PREFIX_CHARACTER_COUNT),
    btoa(JSON.stringify(value)),
    "x".repeat(BHADOO_REVERSE_ENVELOPE_SUFFIX_CHARACTER_COUNT),
  ]
    .join("")
    .split("")
    .toReversed()
    .join("")

const extract = (origin: string, onFirstPages?: (nodes: object) => void) => {
  const targetUrl = `${origin}/0:/Show/`
  const plugin = findLynvoPlugin(targetUrl)
  if (!plugin) {
    throw new Error("No plugin matches the test address")
  }
  return extractBhadooGoogleDriveIndex({
    request: { input: { kind: "source", sourceUrl: targetUrl } },
    targetUrl,
    plugin,
    publicAssetOrigin: env.PUBLIC_ASSET_ORIGIN,
    sourceRequestContext: { startedAtMs: Date.now(), onFirstPages },
  })
}

it("does not wait for a silent dialect and remembers the one that answered", async () => {
  const requests: Array<string> = []
  const silent = Promise.withResolvers<Response>()
  let wasAborted = false
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    const isJson = request.headers.get("Content-Type") === "application/json"
    requests.push(isJson ? "json" : "envelope")
    if (isJson) {
      request.signal.addEventListener("abort", () => {
        wasAborted = true
        silent.reject(new Error("aborted"))
      })
      return silent.promise
    }
    return Promise.resolve(new Response(envelope(page(0, null))))
  })
  const first = await extract("https://silent.workers.dev")
  expect(first.nodes).toMatchObject([{ label: "S01E00.mkv" }])
  expect(requests).toEqual(["json", "envelope"])
  expect(wasAborted).toBe(true)
  await extract("https://silent.workers.dev")
  expect(requests).toEqual(["json", "envelope", "envelope"])
})

it("starts the other dialect at once when the first one is refused", async () => {
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(
      new Request(input, init).headers.get("Content-Type") ===
        "application/json"
        ? new Response("no", { status: 500 })
        : new Response(envelope(page(0, null)))
    )
  )
  const startedAt = Date.now()
  await extract("https://refused.workers.dev")
  expect(Date.now() - startedAt).toBeLessThan(200)
})

it.each([
  [404, "SOURCE_NOT_FOUND"],
  [503, "SOURCE_UNAVAILABLE"],
])("says why both dialects failed with %s", async (status, code) => {
  vi.stubGlobal("fetch", () =>
    Promise.resolve(new Response("no", { status, headers: {} }))
  )
  await expect(
    extract(`https://failed-${status}.workers.dev`)
  ).rejects.toMatchObject({ code })
})

it("shares the pages it already has while it loads the rest", async () => {
  let pages = 0
  vi.stubGlobal("fetch", () => {
    pages += 1
    return Promise.resolve(
      Response.json(page(pages - 1, pages < 3 ? `token-${pages}` : null))
    )
  })
  const shared: Array<object> = []
  const result = await extract("https://paged.workers.dev", (nodes) =>
    shared.push(nodes)
  )
  expect(result.nodes).toHaveLength(3)
  expect(shared).toMatchObject([{ length: 1 }])
})

it("offers the page callback over RPC", async () => {
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json(page(0, null))))
  const result = await exports.default.extract(
    {
      input: { kind: "source", sourceUrl: "https://rpc.workers.dev/0:/Show/" },
    },
    "request-one",
    async () => {}
  )
  expect(result).toMatchObject({ nodes: [{ label: "S01E00.mkv" }] })
})
