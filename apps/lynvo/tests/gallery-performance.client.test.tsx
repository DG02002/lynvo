import { act } from "react"
import { createRoot } from "react-dom/client"
import { vi, it, expect, afterEach } from "vitest"

import { GalleryLibrary } from "~/components/save-list/gallery-library"
import { SaveListSessionProvider } from "~/components/save-list/save-list-session"
import {
  getGalleryGroups,
  useMediaArtworkLookup,
} from "~/features/links/media-artwork"
import type { SavedLinkListItem } from "~/features/links/types"
import { linkItemActions } from "~/features/links/use-link-actions/item-actions"
vi.mock("~/features/links/media-artwork", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMediaArtworkLookup: vi.fn(() => ({ isPending: false })),
}))
const links = Array.from({ length: 300 }, (_, index): SavedLinkListItem => ({
  kind: "saved",
  id: String(index),
  title: "File " + index,
  url: "https://example.com/" + index,
  timestamp: 300 - index,
  metadata: {
    schemaVersion: 3,
    source: {},
    extraction: { extractedLinks: [], extractedAt: 1 },
    playback: { openedUrls: [] },
  },
}))
const actions = { ...linkItemActions, markOpened: vi.fn() }
const handlers = {
  onOpenItem: vi.fn(),
  onOpenGroup: vi.fn(),
  onExitGroup: vi.fn(),
  onMissingGroup: vi.fn(),
}
const gallery = (items: Array<SavedLinkListItem>) => (
  <SaveListSessionProvider
    actions={actions}
    isLoading={false}
    shouldShowRowPosters
  >
    <GalleryLibrary
      links={items}
      isLoading={false}
      openGroupKey={null}
      {...handlers}
    />
  </SaveListSessionProvider>
)
const observers = new Map<Element, (visible: boolean) => void>()
class Visibility {
  readonly notify: (entries: Array<{ isIntersecting: boolean }>) => void
  constructor(notify: (entries: Array<{ isIntersecting: boolean }>) => void) {
    this.notify = notify
  }
  observe(element: Element) {
    observers.set(element, (visible) =>
      this.notify([{ isIntersecting: visible }])
    )
  }
  disconnect() {
    return undefined
  }
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  observers.clear()
})
const show = async (index: number) => {
  await act(async () => {
    for (const [position, notify] of [...observers.values()].entries()) {
      notify(position === index)
    }
    vi.advanceTimersByTime(300)
  })
}
it("changes one gallery item, keeps focus and reclaims distant chunks", async () => {
  vi.useFakeTimers()
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("IntersectionObserver", Visibility)
  const lookup = vi.mocked(useMediaArtworkLookup)
  const container = document.createElement("div")
  document.body.insertAdjacentElement("beforeend", container)
  const root = createRoot(container)
  await act(async () => root.render(gallery(links)))
  const first = container.querySelector<HTMLElement>("[data-nav-key]")
  expect(first).toBeTruthy()
  first?.focus()
  lookup.mockClear()
  const changed = links.slice()
  changed[1] = { ...links[1], title: "Updated" }
  await act(async () => root.render(gallery(changed)))
  expect(lookup).toHaveBeenCalledTimes(1)
  await show(9)
  expect(document.activeElement).toBe(first)
  expect(container.querySelectorAll("[data-nav-key]").length).toBe(60)
  await show(0)
  expect(container.querySelectorAll("*").length).toBeLessThanOrEqual(1500)
  await act(async () => root.unmount())
  container.remove()
})

it("replays a preview activation once only when the live key exists", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("IntersectionObserver", Visibility)
  const container = document.createElement("div")
  document.body.insertAdjacentElement("beforeend", container)
  const root = createRoot(container)
  const [group] = getGalleryGroups(links)
  window.lynvoEarlyPress = group.key
  handlers.onOpenItem.mockClear()
  await act(async () => root.render(gallery(links)))
  expect(handlers.onOpenItem).toHaveBeenCalledTimes(1)
  await act(async () => root.render(null))
  window.lynvoEarlyPress = "gone"
  await act(async () => root.render(gallery(links)))
  expect(handlers.onOpenItem).toHaveBeenCalledTimes(1)
  expect(window.lynvoEarlyPress).toBeUndefined()
  await act(async () => root.unmount())
  container.remove()
})
