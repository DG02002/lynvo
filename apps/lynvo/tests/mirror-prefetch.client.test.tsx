import { beforeEach, expect, it, vi } from "vitest"

import {
  expandMirror,
  prefetchMirror,
} from "~/features/links/use-link-actions/refresh-actions"
import { expandMirrorLinks } from "~/features/links/use-link-actions/refresh-flow"

vi.mock("~/features/links/use-link-actions/refresh-flow", () => ({
  expandMirrorLinks: vi.fn(),
}))

const SHOW = "https://films.example/show"
const load = vi.mocked(expandMirrorLinks)

const open = (name: string, bypassCache = false) =>
  expandMirror(SHOW, name, { bypassCache, throwOnError: true })

beforeEach(async () => {
  load.mockReset().mockResolvedValue([])
  await open("reset")
  load.mockClear()
})

it("stops loading rows early after three that nobody opened", async () => {
  for (const name of ["one", "two", "three", "four", "five", "one"]) {
    prefetchMirror(SHOW, name)
  }
  expect(load.mock.calls.map(([{ lazyItemUrl }]) => lazyItemUrl)).toEqual([
    "one",
    "two",
    "three",
  ])

  await open("two")
  prefetchMirror(SHOW, "six")
  expect(load).toHaveBeenCalledTimes(4)
})

it("shows a failed early load on the first tap and asks again on the next", async () => {
  load.mockRejectedValue(new Error("Daily limit reached."))
  prefetchMirror(SHOW, "film")
  await expect(open("film")).rejects.toThrow("Daily limit reached.")
  expect(load).toHaveBeenCalledTimes(1)

  await expect(open("film")).rejects.toThrow("Daily limit reached.")
  expect(load).toHaveBeenCalledTimes(2)
})

it("always asks again on Refresh", async () => {
  load.mockRejectedValue(new Error("Daily limit reached."))
  prefetchMirror(SHOW, "film")
  await expect(open("film", true)).rejects.toThrow("Daily limit reached.")
  expect(load).toHaveBeenCalledTimes(2)
})
