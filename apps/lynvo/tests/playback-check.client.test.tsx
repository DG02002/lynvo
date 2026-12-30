import { afterEach, expect, it, vi } from "vitest"

import { confirmPlayback } from "~/features/links/playback-check"

afterEach(() => vi.unstubAllGlobals())

const FILE = "https://files.example/film.mkv"

const confirm = async (reply: () => Promise<Response>) => {
  vi.stubGlobal("fetch", reply)
  const onPlayed = vi.fn()
  const onProblem = vi.fn()
  await confirmPlayback(FILE, onPlayed, onProblem)
  return { onPlayed, onProblem }
}

it.each([
  ["the source has no known problem", async () => Response.json({})],
  ["the check itself fails", () => Promise.reject(new TypeError("offline"))],
])("marks a file as played when %s", async (_name, reply) => {
  const { onPlayed, onProblem } = await confirm(reply)
  expect(onPlayed).toHaveBeenCalledOnce()
  expect(onProblem).not.toHaveBeenCalled()
})

it("gives the reason and does not mark the file as played", async () => {
  const { onPlayed, onProblem } = await confirm(async () =>
    Response.json({ problem: "SOURCE_QUOTA_EXCEEDED" })
  )
  expect(onProblem).toHaveBeenCalledWith({
    message: "The source site has used up its download limit for this file.",
    serverReason: "has used up its download limit for this file.",
  })
  expect(onPlayed).not.toHaveBeenCalled()
})
