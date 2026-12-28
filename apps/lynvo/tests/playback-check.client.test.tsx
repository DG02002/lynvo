import { afterEach, expect, it, vi } from "vitest"

import { confirmPlayback } from "~/features/links/playback-check"
import { showErrorToast } from "~/lib/toast-notifications"

vi.mock("~/lib/toast-notifications", () => ({ showErrorToast: vi.fn() }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.mocked(showErrorToast).mockClear()
})

const FILE = "https://files.example/film.mkv"

const answer = (reply: () => Promise<Response>) => vi.stubGlobal("fetch", reply)

it("marks a file as played when the source has no known problem", async () => {
  answer(async () => Response.json({}))
  const onPlayed = vi.fn()
  await confirmPlayback(FILE, onPlayed)
  expect(onPlayed).toHaveBeenCalledOnce()
  expect(showErrorToast).not.toHaveBeenCalled()
})

it("marks a file as played when the check itself fails", async () => {
  answer(() => Promise.reject(new TypeError("offline")))
  const onPlayed = vi.fn()
  await confirmPlayback(FILE, onPlayed)
  expect(onPlayed).toHaveBeenCalledOnce()
})

it("shows the reason once the person is back on the page", async () => {
  answer(async () => Response.json({ problem: "SOURCE_QUOTA_EXCEEDED" }))
  const hidden = Promise.withResolvers<void>()
  const visibility = vi
    .spyOn(document, "visibilityState", "get")
    .mockImplementation(() => {
      hidden.resolve()
      return "hidden"
    })
  const onPlayed = vi.fn()
  const checked = confirmPlayback(FILE, onPlayed)
  await hidden.promise
  expect(showErrorToast).not.toHaveBeenCalled()

  visibility.mockReturnValue("visible")
  document.dispatchEvent(new Event("visibilitychange"))
  await checked
  expect(showErrorToast).toHaveBeenCalledWith({
    title: "This link can’t play right now",
    description:
      "The source site has used up its download limit for this file. Try again later or use another link.",
  })
  expect(onPlayed).not.toHaveBeenCalled()
})
