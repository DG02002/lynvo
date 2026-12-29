import { afterEach, expect, it, vi } from "vitest"

import { createSession, createUser, sendToWorker } from "./support/account"

afterEach(() => vi.unstubAllGlobals())

const FILE = "https://files.example/film.mkv"

const signIn = async () => (await createSession(await createUser())).cookie

const check = async (cookie: string, body: object = { url: FILE }) => {
  const response = await sendToWorker("/api/playback/check", { cookie, body })
  return { status: response.status, body: await response.json() }
}

it.each([
  [
    "a used-up quota",
    () =>
      Response.json(
        { error: { errors: [{ reason: "downloadQuotaExceeded" }] } },
        { status: 403 }
      ),
    { problem: "SOURCE_QUOTA_EXCEEDED" },
  ],
  [
    "a deleted file",
    () => new Response("Not found", { status: 404 }),
    { problem: "SOURCE_NOT_FOUND" },
  ],
  ["a working file", () => new Response("x", { status: 206 }), {}],
  ["a refusal", () => new Response("Forbidden", { status: 403 }), {}],
  ["a busy site", () => new Response(null, { status: 503 }), {}],
  [
    "a server that sends the whole file",
    () => new Response("x", { headers: { "Content-Length": "5000000000" } }),
    {},
  ],
  ["a dead site", () => Promise.reject(new Error("internal error")), {}],
])("answers for %s", async (_name, reply, expected) => {
  const cookie = await signIn()
  const requested: Array<string | null> = []
  vi.stubGlobal("fetch", async (request: Request) => {
    requested.push(request.headers.get("Range"))
    return await reply()
  })
  expect(await check(cookie)).toEqual({ status: 200, body: expected })
  expect(requested).toEqual(["bytes=0-0"])
})

it("never asks a private address and needs a signed-in user", async () => {
  const cookie = await signIn()
  const fetchUpstream = vi.fn()
  vi.stubGlobal("fetch", fetchUpstream)
  const metadata = { url: "http://169.254.169.254/latest" }
  expect(await check(cookie, metadata)).toEqual({ status: 200, body: {} })
  expect((await check("", { url: FILE })).status).toBe(401)
  expect((await check(cookie, {})).status).toBe(400)
  expect(fetchUpstream).not.toHaveBeenCalled()
})

const pick = async (cookie: string, servers: ReadonlyArray<object>) => {
  const response = await sendToWorker("/api/playback/pick", {
    cookie,
    body: { servers },
  })
  return { status: response.status, body: await response.json() }
}

const server = (name: string) => `https://${name}.example/film.mkv`

const answerByServer = (replies: Record<string, () => Promise<Response>>) =>
  vi.stubGlobal("fetch", (request: Request) => {
    expect(request.headers.get("Range")).toBe("bytes=0-0")
    return replies[new URL(request.url).hostname.split(".")[0]]()
  })

const video = (status: number) => async () =>
  new Response("x", { status, headers: { "Content-Type": "video/x-matroska" } })

it("picks the first working server in the given order, not the fastest one", async () => {
  const cookie = await signIn()
  const fastAnswered = Promise.withResolvers<void>()
  answerByServer({
    dead: async () => new Response("Not found", { status: 404 }),
    page: async () =>
      new Response("<html></html>", {
        headers: { "Content-Type": "text/html" },
      }),
    slow: async () => {
      await fastAnswered.promise
      return await video(206)()
    },
    fast: async () => {
      const response = await video(206)()
      fastAnswered.resolve()
      return response
    },
  })
  expect(
    await pick(
      cookie,
      ["dead", "page", "slow", "fast"].map((name) => ({ url: server(name) }))
    )
  ).toEqual({
    status: 200,
    body: { picked: { url: server("slow"), rangeRequest: "supported" } },
  })
})

it("reports whether the picked server can resume", async () => {
  const cookie = await signIn()
  answerByServer({ whole: video(200) })
  const url = server("whole")
  expect((await pick(cookie, [{ url }])).body).toEqual({
    picked: { url, rangeRequest: "unsupported" },
  })
  expect(
    (await pick(cookie, [{ url, rangeRequest: "supported" }])).body
  ).toEqual({ picked: { url, rangeRequest: "supported" } })
})

it("picks nothing when no server works and refuses long or private lists", async () => {
  const cookie = await signIn()
  answerByServer({
    denied: async () => Response.json({ success: false }, { status: 403 }),
    spent: async () =>
      new Response("The download quota for this file has been exceeded.", {
        status: 403,
      }),
    page: async () => Response.json({ success: false }),
    gone: () => Promise.reject(new Error("internal error")),
  })
  expect(
    await pick(cookie, [
      { url: "http://169.254.169.254/latest" },
      { url: server("denied") },
      { url: server("spent") },
      { url: server("page") },
      { url: server("gone") },
    ])
  ).toEqual({
    status: 200,
    body: {
      problems: [
        {
          url: "http://169.254.169.254/latest",
          code: "SOURCE_UNAVAILABLE",
        },
        { url: server("denied"), code: "SOURCE_DENIED" },
        { url: server("spent"), code: "SOURCE_QUOTA_EXCEEDED" },
        { url: server("page"), code: "SOURCE_UNAVAILABLE" },
        { url: server("gone"), code: "SOURCE_UNAVAILABLE" },
      ],
    },
  })
  expect((await pick(cookie, [])).status).toBe(400)
  expect(
    (
      await pick(
        cookie,
        Array.from({ length: 11 }, () => ({ url: FILE }))
      )
    ).status
  ).toBe(400)
  expect((await pick("", [{ url: FILE }])).status).toBe(401)
})
