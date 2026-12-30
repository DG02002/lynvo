import { beforeEach, expect, it, vi } from "vitest"

import { expandMirror } from "~/features/links/use-link-actions/refresh-actions"
import { expandMirrorLinks } from "~/features/links/use-link-actions/refresh-flow"

vi.mock("~/features/links/use-link-actions/refresh-flow", () => ({
  expandMirrorLinks: vi.fn(),
}))

const SHOW = "https://films.example/show"
const load = vi.mocked(expandMirrorLinks)

beforeEach(() => {
  load.mockReset().mockRejectedValue(new Error("Daily limit reached."))
})

it("loads servers once for two requests at the same time", async () => {
  load.mockResolvedValue([])
  await Promise.all([expandMirror(SHOW, "film"), expandMirror(SHOW, "film")])
  expect(load).toHaveBeenCalledTimes(1)
})

it("asks again after a failed load", async () => {
  await expect(expandMirror(SHOW, "film")).rejects.toThrow("Daily limit")
  await expect(expandMirror(SHOW, "film")).rejects.toThrow("Daily limit")
  expect(load).toHaveBeenCalledTimes(2)
})
