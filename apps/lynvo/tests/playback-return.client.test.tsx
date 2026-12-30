import { act, useRef } from "react"
import { createRoot } from "react-dom/client"
import { it, expect, vi } from "vitest"

import { useSpatialNavigation } from "~/hooks/use-spatial-navigation"
import { returnPlace } from "~/lib/last-place"

const session = vi.hoisted(() => vi.fn<() => { userId: string } | undefined>())
vi.mock("~/lib/session-store", () => ({ getSessionUser: session }))
const Episodes = () => {
  const containerRef = useRef<HTMLDivElement>(null)
  useSpatialNavigation({ containerRef, viewKey: "episodes" })
  return (
    <div ref={containerRef}>
      <button type="button" data-nav-key="episode">
        Episode
      </button>
      <button type="button" data-nav-key="next">
        Next
      </button>
    </div>
  )
}
it("returns to the played episode once after the session arrives", async ({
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
      scroll: 0,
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
  await act(async () => root.render(<Episodes />))
  expect(document.activeElement).toBe(host.querySelector("button"))
  expect(returnPlace("episodes")).toBeUndefined()
  expect(localStorage.getItem(key)).toBeNull()
})
