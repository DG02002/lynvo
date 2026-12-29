import { act, useRef, useLayoutEffect } from "react"
import { createRoot } from "react-dom/client"
import { it, expect, vi } from "vitest"

import { useSpatialNavigation } from "~/hooks/use-spatial-navigation"
import { returnPlace, wasExpanded } from "~/lib/last-place"
import { PREPARE_NEXT_EVENT } from "~/lib/navigation-keys"

const session = vi.hoisted(() => vi.fn<() => { userId: string } | undefined>())
vi.mock("~/lib/session-store", () => ({ getSessionUser: session }))
const prepare = vi.fn()
const NextEpisode = () => {
  const ref = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const row = ref.current
    row?.addEventListener(PREPARE_NEXT_EVENT, prepare)
    return () => row?.removeEventListener(PREPARE_NEXT_EVENT, prepare)
  }, [])
  return (
    <button ref={ref} type="button" data-nav-key="next" data-prefetch-row>
      Next
    </button>
  )
}
const Episodes = () => {
  const containerRef = useRef<HTMLDivElement>(null)
  useSpatialNavigation({ containerRef, viewKey: "episodes" })
  return (
    <div ref={containerRef}>
      <button type="button" data-nav-key="episode" data-prefetch-row>
        Episode
      </button>
      <NextEpisode />
    </div>
  )
}
it("restores playback once after the session arrives and prepares the next episode without moving focus", async ({
  onTestFinished,
}) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const key = "lynvo-last-place:v1"
  localStorage.setItem(
    key,
    JSON.stringify({
      time: Date.now(),
      userId: "owner",
      view: "episodes",
      address: location.pathname + location.search,
      focus: "episode",
      expanded: "episode",
      scroll: 0,
      played: true,
    })
  )
  const host = document.createElement("div")
  document.body.insertAdjacentElement("beforeend", host)
  const root = createRoot(host)
  onTestFinished(async () => {
    await act(async () => root.unmount())
    host.remove()
    localStorage.removeItem(key)
    vi.unstubAllGlobals()
  })
  expect(returnPlace("episodes")).toBeUndefined()
  session.mockReturnValue({ userId: "owner" })
  expect(wasExpanded("episode")).toBe(true)
  await act(async () => root.render(<Episodes />))
  expect(document.activeElement).toBe(host.querySelector("button"))
  expect(prepare).toHaveBeenCalledOnce()
  expect(returnPlace("episodes")).toBeUndefined()
  expect(localStorage.getItem(key)).toBeNull()
})
