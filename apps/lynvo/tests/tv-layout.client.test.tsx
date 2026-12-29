import { act, useRef } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, expect, it, vi, onTestFinished } from "vitest"

import { DeviceApproval } from "~/components/auth/device-approval"
import { SaveListImmersiveLoadingState } from "~/components/save-list/save-list-state"
import { useFinderScrollRestoration } from "~/components/save-list/use-finder-scroll-restoration"
import { useSaveListFullscreen } from "~/components/save-list/use-save-list-fullscreen"

vi.mock("~/components/app-link", () => ({ Link: () => null }))
vi.mock("~/components/save-list/season-artwork-panel", () => ({
  SeasonArtworkPanel: () => <span>Artwork</span>,
}))
const approval = vi.hoisted(() => Promise.withResolvers<unknown>())
vi.mock("~/components/auth/device-auth-http", () => ({
  readDeviceCodeApproval: () => approval.promise,
}))
afterEach(() => {
  vi.unstubAllGlobals()
})
const setup = () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const host = document.createElement("div")
  const root = createRoot(host)
  onTestFinished(async () => {
    await act(async () => root.unmount())
  })
  return { host, root }
}
it("keeps the approval button disabled and mounted until verification completes", async () => {
  const { host, root } = setup()
  const original = location.href
  history.replaceState(null, "", "?user_code=ABCD-EFGH")
  onTestFinished(() => history.replaceState(null, "", original))
  await act(async () => root.render(<DeviceApproval />))
  const button = host.querySelector("button")
  expect(button?.textContent).toContain("Approve sign-in")
  expect(button?.disabled).toBe(true)
  expect(host.querySelector("[role=status]")?.textContent).toContain(
    "Checking code"
  )
  await act(async () =>
    approval.resolve({ status: "pending", expiresAt: Date.now() + 60_000 })
  )
  expect(host.querySelector("button")).toBe(button)
  expect(button?.disabled).toBe(false)
})
it("keeps the folder aside empty until artwork is available", async () => {
  const { host, root } = setup()
  const render = (path?: string) =>
    act(async () =>
      root.render(
        <SaveListImmersiveLoadingState
          kind="folder"
          onNavigateBack={vi.fn()}
          savedArtwork={
            path
              ? { artworkSource: "tmdb", posterPath: path }
              : { artworkSource: "none" }
          }
        />
      )
    )
  await render()
  expect(
    host.querySelector("aside[data-immersive-aside]")?.childElementCount
  ).toBe(0)
  await render("/poster.jpg")
  expect(host.textContent).toContain("Artwork")
})
const Folder = () => {
  useFinderScrollRestoration({
    contentRef: useRef<HTMLDivElement>(null),
    currentFolderKey: "episode",
    storageKey: "positions",
  })
  return null
}
const Fullscreen = () => {
  useSaveListFullscreen(true)
  return <Folder />
}
it("preserves restored TV Bro window scroll without locking the body", async () => {
  vi.stubGlobal("TVBro", {})
  sessionStorage.setItem("positions", JSON.stringify({ episode: 123 }))
  onTestFinished(() => sessionStorage.removeItem("positions"))
  const { root } = setup()
  await act(async () => root.render(<Fullscreen />))
  expect(document.body.style.overflow).toBe("")
  expect(window.scrollY).toBe(123)
})
