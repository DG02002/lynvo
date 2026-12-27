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
