import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createGalleryGroupArtworkSetter } from "~/components/save-list/gallery-group-menu"
import { GallerySaveGrid as GallerySaveGridView } from "~/components/save-list/gallery-save-grid"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import type { GalleryGroup } from "~/features/links/media-artwork"
import type { LinkListItem } from "~/features/links/types"
import { AUTO_SAVE_LINKS_STORAGE_KEY } from "~/features/site/settings/auto-save-links-preference"
import { CARD_MENU_LONG_PRESS_DURATION_MS } from "~/lib/constants"

import { createMemoryStorage } from "../memory-storage"
import { createLinkItemActions } from "../support/link-item-actions"
import { SaveListSessionTestProvider } from "../support/save-list-session-provider"

interface GallerySaveGridHarnessProps {
  readonly groups: ReadonlyArray<GalleryGroup>
  readonly actions: LinkItemActions
  readonly extractingItems: Set<string>
  readonly isHydrating: boolean
  readonly highlightedId: string | null
  readonly currentTimeMs?: number
  readonly onOpenItem: (itemUrl: string) => void
  readonly onOpenGroup: (groupKey: string) => void
}

const GallerySaveGrid = ({
  groups,
  actions,
  extractingItems,
  isHydrating,
  highlightedId,
  currentTimeMs,
  onOpenItem,
  onOpenGroup,
}: GallerySaveGridHarnessProps) => (
  <SaveListSessionTestProvider
    actions={actions}
    extractingItems={extractingItems}
    isHydrating={isHydrating}
    highlightedId={highlightedId}
  >
    <GallerySaveGridView
      groups={groups}
      currentTimeMs={currentTimeMs}
      onOpenItem={onOpenItem}
      onOpenGroup={onOpenGroup}
    />
  </SaveListSessionTestProvider>
)

const createQueuedItem = (
  extractionStatus?: LinkListItem["extractionStatus"]
): LinkListItem => ({
  kind: "saved",
  id: "queued-item",
  url: "https://media.example/queued-item",
  timestamp: Date.now(),
  title: "Queued item",
  metadata: {
    schemaVersion: 3,
    source: {
      pluginName: "Example Source",
      pluginServerId: "ui-test-plugin-server",
    },
    extraction: { extractedLinks: [] },
    playback: { openedUrls: [] },
  },
  extractionStatus,
})

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
})

afterEach(() => {
  vi.useRealTimers()
})

const renderQueuedGrid = (
  item: LinkListItem,
  actions = createLinkItemActions()
) =>
  render(
    <GallerySaveGrid
      groups={[
        {
          key: "item:queued-item",
          displayTitle: "Queued item",
          artworkRequest: undefined,
          lastAddedAt: Date.now(),
          items: [item],
        },
      ]}
      actions={actions}
      extractingItems={new Set()}
      isHydrating={false}
      highlightedId={null}
      onOpenItem={vi.fn()}
      onOpenGroup={vi.fn()}
    />
  )

const createGroupItems = (): [LinkListItem, LinkListItem] => [
  createQueuedItem(undefined),
  {
    ...createQueuedItem(undefined),
    id: "group-item-2",
    url: "https://media.example/group-item-2",
  },
]

const renderGroupGrid = (
  actions: LinkItemActions
): [LinkListItem, LinkListItem] => {
  const items = createGroupItems()
  render(
    <GallerySaveGrid
      groups={[
        {
          key: "movie:moonlight",
          displayTitle: "Moonlight",
          artworkRequest: undefined,
          lastAddedAt: Date.now(),
          items,
        },
      ]}
      actions={actions}
      extractingItems={new Set()}
      isHydrating={false}
      highlightedId={null}
      onOpenItem={vi.fn()}
      onOpenGroup={vi.fn()}
    />
  )
  return items
}

describe("GallerySaveGrid", () => {
  it("applies a group artwork choice to every saved item", () => {
    const firstItem = createQueuedItem()
    const secondItem: LinkListItem = {
      ...firstItem,
      id: "second-queued-item",
      url: "https://media.example/second-queued-item",
    }
    const group: GalleryGroup = {
      key: "movie:sample",
      displayTitle: "Sample movie",
      artworkRequest: undefined,
      lastAddedAt: Date.now(),
      items: [firstItem, secondItem],
    }
    const setArtwork = vi.fn()
    const identity = {
      providerId: 42,
      title: "Sample movie",
      mediaKind: "movie" as const,
    }

    createGalleryGroupArtworkSetter(group, setArtwork)?.(
      firstItem.url,
      identity
    )

    expect(setArtwork).toHaveBeenNthCalledWith(1, firstItem.url, identity)
    expect(setArtwork).toHaveBeenNthCalledWith(2, secondItem.url, identity)
    expect(setArtwork).toHaveBeenCalledTimes(2)
  })

  it("shows its groups in one Recent section", () => {
    renderQueuedGrid(createQueuedItem())

    const recentSections = screen.getAllByRole("region", { name: "Recent" })
    expect(recentSections).toHaveLength(1)
    expect(recentSections[0]).toContainElement(
      screen.getByTestId("gallery-save-item")
    )
  })

  it("renders a queued item with a pulsing poster skeleton and shimmering title only", () => {
    renderQueuedGrid(createQueuedItem({ state: "queued" }))

    const queuedItem = screen.getByTestId("gallery-save-item")
    expect(queuedItem).toHaveAttribute("data-extraction-state", "queued")

    const posterSkeleton = queuedItem.querySelector(".loading-skeleton-pulse")
    expect(posterSkeleton).toBeInTheDocument()
    expect(
      posterSkeleton?.closest(String.raw`.aspect-2\/3`)
    ).toBeInTheDocument()

    const queuedTitle = screen.getByText("Waiting to load…")
    expect(queuedTitle).toHaveClass("shimmer")
    expect(queuedTitle.parentElement?.parentElement).toHaveClass(
      "font-heading",
      "text-base",
      "font-normal"
    )
    expect(queuedItem.className).not.toContain("shimmer")
  })

  it("closes the loading state and restores the real title when extraction ends", () => {
    const view = renderQueuedGrid(createQueuedItem({ state: "running" }))

    view.rerender(
      <GallerySaveGrid
        groups={[
          {
            key: "item:queued-item",
            displayTitle: "Queued item",
            artworkRequest: undefined,
            lastAddedAt: Date.now(),
            items: [createQueuedItem(undefined)],
          },
        ]}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        isHydrating={false}
        highlightedId={null}
        onOpenItem={vi.fn()}
        onOpenGroup={vi.fn()}
      />
    )

    const settledItem = screen.getByTestId("gallery-save-item")
    expect(
      settledItem.querySelector(".loading-skeleton-pulse")
    ).not.toBeInTheDocument()
    expect(screen.queryByText("Waiting to load…")).not.toBeInTheDocument()

    const settledHeading = screen.getByRole("heading", { name: "Queued item" })
    expect(settledHeading).toBeVisible()
  })

  it("opens the group page for a single movie and uses mobile gallery polish", () => {
    const onOpenGroup = vi.fn()
    const movieItem: LinkListItem = {
      kind: "saved",
      id: "movie-item",
      url: "https://media.example/movie",
      timestamp: Date.now(),
      title: "Sample Feature",
      metadata: {
        schemaVersion: 3,
        source: {
          pluginName: "Example Source",
          pluginServerId: "ui-test-plugin-server",
        },
        extraction: {
          extractedLinks: [
            {
              id: "movie-file",
              url: "https://media.example/movie/file.mkv",
              label: "Sample.in.the.Feature.2017.mkv",
              mediaNodeKind: "playable",
              type: "file",
            },
          ],
        },
        playback: { openedUrls: [] },
      },
    }

    render(
      <GallerySaveGrid
        groups={[
          {
            key: "movie:sample feature:2017",
            displayTitle: "Sample Feature (2017)",
            artworkRequest: undefined,
            lastAddedAt: Date.now(),
            items: [movieItem],
          },
        ]}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        isHydrating={false}
        highlightedId={null}
        onOpenItem={vi.fn()}
        onOpenGroup={onOpenGroup}
      />
    )

    const menuTrigger = screen.getByRole("button", {
      name: "Open menu for Sample Feature",
    })
    expect(menuTrigger).toHaveAttribute("tabindex", "0")
    menuTrigger.focus()
    expect(menuTrigger).toHaveFocus()
    act(() => {
      fireEvent.keyDown(menuTrigger, { key: "Enter" })
      // jsdom does not synthesize native button activation from Enter.
      menuTrigger.click()
    })
    expect(screen.getByText("Copy Source link")).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole("button", { name: "Open Sample Feature (2017)" })
    )
    expect(onOpenGroup).toHaveBeenCalledWith("movie:sample feature:2017")

    const movieElement = screen.getByTestId("gallery-save-item")
    expect(movieElement.querySelector(String.raw`.aspect-2\/3`)).toHaveClass(
      "rounded-xl",
      "sm:rounded-2xl"
    )
    expect(movieElement.closest(".grid")).toHaveClass(
      "grid-cols-2",
      "sm:grid-cols-3",
      "md:grid-cols-5",
      "lg:grid-cols-6"
    )
  })

  it("opens the item menu after a touch long press", () => {
    vi.useFakeTimers()
    const movieItem: LinkListItem = {
      ...createQueuedItem(undefined),
      title: "Touch menu item",
    }
    renderQueuedGrid(movieItem)

    const itemButton = screen.getByRole("button", {
      name: "View Touch menu item",
    })
    Object.defineProperties(itemButton, {
      setPointerCapture: { value: vi.fn() },
      hasPointerCapture: { value: vi.fn(() => false) },
    })

    fireEvent.pointerDown(itemButton, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 20,
      clientY: 20,
    })
    void act(() => vi.advanceTimersByTime(CARD_MENU_LONG_PRESS_DURATION_MS))

    expect(screen.getByText("Copy Source link")).toBeInTheDocument()
  })

  it("opens the item menu on right click instead of the browser menu", () => {
    const movieItem: LinkListItem = {
      ...createQueuedItem(undefined),
      title: "Right click item",
    }
    renderQueuedGrid(movieItem)

    const wasNotPrevented = fireEvent.contextMenu(
      screen.getByRole("button", { name: "View Right click item" })
    )

    expect(wasNotPrevented).toBe(false)
    expect(screen.getByText("Copy Source link")).toBeInTheDocument()
  })

  it("keeps Refresh reachable from a failed Saved link in Gallery view", () => {
    vi.stubGlobal("localStorage", createMemoryStorage())
    localStorage.setItem(AUTO_SAVE_LINKS_STORAGE_KEY, "true")
    const actions = createLinkItemActions()
    const failedItem = {
      ...createQueuedItem({
        state: "failed",
        error: "Source unavailable",
      }),
      title: "Failed item",
    }

    renderQueuedGrid(failedItem, actions)

    fireEvent.click(
      screen.getByRole("button", { name: "Open menu for Failed item" })
    )
    fireEvent.click(screen.getByRole("menuitem", { name: "Refresh" }))

    expect(actions.softRefresh).toHaveBeenCalledWith(failedItem.url)
  })

  it("opens the Gallery group menu after a touch long press", () => {
    vi.useFakeTimers()
    renderGroupGrid(createLinkItemActions())

    const groupButton = screen.getByRole("button", {
      name: "Open Moonlight",
    })
    Object.defineProperties(groupButton, {
      setPointerCapture: { value: vi.fn() },
      hasPointerCapture: { value: vi.fn(() => false) },
    })

    fireEvent.pointerDown(groupButton, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 20,
      clientY: 20,
    })
    void act(() => vi.advanceTimersByTime(CARD_MENU_LONG_PRESS_DURATION_MS))

    expect(
      screen.getByRole("menuitem", { name: "Delete all" })
    ).toBeInTheDocument()
  })

  it("offers Change artwork on a Gallery group card", () => {
    renderGroupGrid(createLinkItemActions({ setArtwork: vi.fn() }))

    fireEvent.click(
      screen.getByRole("button", { name: "Open menu for Moonlight" })
    )
    fireEvent.click(screen.getByRole("menuitem", { name: "Change artwork" }))

    expect(
      screen.getByRole("dialog", { name: "Change artwork" })
    ).toBeInTheDocument()
  })

  it("deletes every Saved link from a Gallery group menu", () => {
    const actions = createLinkItemActions()
    const [firstItem, secondItem] = renderGroupGrid(actions)

    fireEvent.click(
      screen.getByRole("button", { name: "Open menu for Moonlight" })
    )
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete all" }))

    expect(
      screen.getByRole("heading", {
        name: "Remove 2 items from your library?",
      })
    ).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "Delete all" }))

    expect(actions.removeMany).toHaveBeenCalledTimes(1)
    expect(actions.removeMany).toHaveBeenCalledWith([
      { url: firstItem.url, id: firstItem.id },
      { url: secondItem.url, id: secondItem.id },
    ])
    expect(actions.remove).not.toHaveBeenCalled()
  })

  it("shows a poster skeleton while artwork is being looked up", () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(
      // SAFETY: never-settling promise mimics an in-flight lookup; the assertion-free mock needs no Response body
      () => new Promise(() => {})
    )

    render(
      <GallerySaveGrid
        groups={[
          {
            key: "movie:sample feature:2017",
            displayTitle: "Sample Feature (2017)",
            artworkRequest: {
              mediaKind: "movie",
              title: "Sample Feature",
              year: 2017,
            },
            lastAddedAt: Date.now(),
            items: [createQueuedItem(undefined)],
          },
        ]}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        isHydrating={false}
        highlightedId={null}
        onOpenItem={vi.fn()}
        onOpenGroup={vi.fn()}
      />
    )

    const movieItem = screen.getByTestId("gallery-save-item")
    expect(screen.queryByText("No poster found")).not.toBeInTheDocument()
    expect(
      movieItem.querySelector(".loading-skeleton-pulse")
    ).toBeInTheDocument()

    vi.restoreAllMocks()
  })

  it("offers artwork selection when a single item has no poster", () => {
    const actions = {
      ...createLinkItemActions(),
      setArtwork: vi.fn(),
    }

    render(
      <GallerySaveGrid
        groups={[
          {
            key: "item:no-poster",
            displayTitle: "No poster item",
            artworkRequest: undefined,
            lastAddedAt: Date.now(),
            items: [createQueuedItem(undefined)],
          },
        ]}
        actions={actions}
        extractingItems={new Set()}
        isHydrating={false}
        highlightedId={null}
        onOpenItem={vi.fn()}
        onOpenGroup={vi.fn()}
      />
    )

    fireEvent.click(screen.getByRole("button", { name: "Change artwork" }))

    expect(
      screen.getByRole("heading", { name: "Change artwork" })
    ).toBeVisible()
  })

  it("offers artwork selection for a group without a poster", () => {
    const actions = {
      ...createLinkItemActions(),
      setArtwork: vi.fn(),
    }
    const secondItem: LinkListItem = {
      ...createQueuedItem(undefined),
      id: "queued-item-2",
      url: "https://media.example/queued-item-2",
    }

    render(
      <GallerySaveGrid
        groups={[
          {
            key: "movie:no-poster-group",
            displayTitle: "No poster group",
            artworkRequest: undefined,
            lastAddedAt: Date.now(),
            items: [createQueuedItem(undefined), secondItem],
          },
        ]}
        actions={actions}
        extractingItems={new Set()}
        isHydrating={false}
        highlightedId={null}
        onOpenItem={vi.fn()}
        onOpenGroup={vi.fn()}
      />
    )

    fireEvent.click(screen.getByRole("button", { name: "Change artwork" }))

    expect(
      screen.getByRole("heading", { name: "Change artwork" })
    ).toBeVisible()
  })

  it("applies artwork chosen from a posterless group card to every item", async () => {
    const items = createGroupItems()
    const setArtwork = vi.fn()
    const artworkIdentity = {
      providerId: 42,
      title: "Moonlight",
      year: 2016,
      mediaKind: "movie" as const,
    }
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(
        Response.json({
          results: [
            {
              candidates: [
                {
                  ...artworkIdentity,
                  posterPath: "/moonlight.jpg",
                },
              ],
            },
          ],
        })
      )
    )

    try {
      render(
        <GallerySaveGrid
          groups={[
            {
              key: "movie:moonlight",
              displayTitle: "Moonlight",
              artworkRequest: undefined,
              lastAddedAt: Date.now(),
              items,
            },
          ]}
          actions={{ ...createLinkItemActions(), setArtwork }}
          extractingItems={new Set()}
          isHydrating={false}
          highlightedId={null}
          onOpenItem={vi.fn()}
          onOpenGroup={vi.fn()}
        />
      )

      fireEvent.click(screen.getByRole("button", { name: "Change artwork" }))
      const searchInput = screen.getByRole("textbox", { name: "Search title" })
      fireEvent.change(searchInput, { target: { value: "Moonlight" } })
      fireEvent.submit(searchInput.closest("form")!)
      fireEvent.click(
        await screen.findByRole("button", { name: "Moonlight (2016)" })
      )
      fireEvent.click(
        await screen.findByRole("button", { name: "Use artwork" })
      )

      expect(setArtwork).toHaveBeenNthCalledWith(
        1,
        items[0].url,
        artworkIdentity
      )
      expect(setArtwork).toHaveBeenNthCalledWith(
        2,
        items[1].url,
        artworkIdentity
      )
      expect(setArtwork).toHaveBeenCalledTimes(2)
    } finally {
      fetch.mockRestore()
    }
  })

  it("keeps a merged group openable while one episode is still extracting", () => {
    render(
      <GallerySaveGrid
        groups={[
          {
            key: "tv:sample series::S01",
            displayTitle: "Sample Series S01",
            artworkRequest: undefined,
            lastAddedAt: Date.now(),
            items: [
              createQueuedItem({ state: "queued" }),
              {
                ...createQueuedItem(undefined),
                id: "ready-episode",
                url: "https://media.example/ready-episode",
                title: "Sample.Series.S01E01.1080p.mkv",
              },
            ],
          },
        ]}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        isHydrating={false}
        highlightedId={null}
        onOpenItem={vi.fn()}
        onOpenGroup={vi.fn()}
      />
    )

    const groupItem = screen.getByTestId("gallery-save-item")
    expect(groupItem).toHaveAttribute("data-extraction-state", "queued")
    expect(
      groupItem.querySelector(".loading-skeleton-pulse")
    ).not.toBeInTheDocument()
    expect(screen.getByText("Waiting to load…")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Open Sample Series S01" })
    ).toBeInTheDocument()
  })

  it("shows a failed member in a Gallery group without blocking the group", () => {
    render(
      <GallerySaveGrid
        groups={[
          {
            key: "tv:sample series::S01",
            displayTitle: "Sample Series S01",
            artworkRequest: undefined,
            lastAddedAt: Date.now(),
            items: [
              createQueuedItem({
                state: "failed",
                error: "Source unavailable",
              }),
              {
                ...createQueuedItem(undefined),
                id: "ready-episode",
                url: "https://media.example/ready-episode",
                title: "Sample.Series.S01E02.1080p.mkv",
              },
            ],
          },
        ]}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        isHydrating={false}
        highlightedId={null}
        onOpenItem={vi.fn()}
        onOpenGroup={vi.fn()}
      />
    )

    const groupItem = screen.getByTestId("gallery-save-item")
    expect(groupItem).toHaveAttribute("data-extraction-state", "failed")
    expect(screen.getByText("Source unavailable")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Open Sample Series S01" })
    ).toBeInTheDocument()
  })

  it("shows a refreshed failed member as loading instead of failed", () => {
    const failedItem = createQueuedItem({
      state: "failed",
      error: "Source unavailable",
    })

    render(
      <GallerySaveGrid
        groups={[
          {
            key: "tv:sample series::S01",
            displayTitle: "Sample Series S01",
            artworkRequest: undefined,
            lastAddedAt: Date.now(),
            items: [
              failedItem,
              {
                ...createQueuedItem(undefined),
                id: "ready-episode",
                url: "https://media.example/ready-episode",
                title: "Sample.Series.S01E02.1080p.mkv",
              },
            ],
          },
        ]}
        actions={createLinkItemActions()}
        extractingItems={new Set([failedItem.url])}
        isHydrating={false}
        highlightedId={null}
        onOpenItem={vi.fn()}
        onOpenGroup={vi.fn()}
      />
    )

    const groupItem = screen.getByTestId("gallery-save-item")
    expect(groupItem).toHaveAttribute("data-extraction-state", "running")
    expect(screen.getByText("Loading links…")).toBeInTheDocument()
    expect(screen.queryByText("Source unavailable")).not.toBeInTheDocument()
  })

  it("keeps a queued single item queued while showing active refresh feedback", () => {
    render(
      <GallerySaveGrid
        groups={[
          {
            key: "item:queued-item",
            displayTitle: "Queued item",
            artworkRequest: undefined,
            lastAddedAt: Date.now(),
            items: [createQueuedItem({ state: "queued" })],
          },
        ]}
        actions={createLinkItemActions()}
        extractingItems={new Set(["https://media.example/queued-item"])}
        isHydrating={false}
        highlightedId={null}
        onOpenItem={vi.fn()}
        onOpenGroup={vi.fn()}
      />
    )

    const groupItem = screen.getByTestId("gallery-save-item")
    expect(groupItem).toHaveAttribute("data-extraction-state", "queued")
    expect(screen.getByText("Waiting to load…")).toBeInTheDocument()
  })

  it("offers the Saved link Choose links action in manual mode until a selection is confirmed", () => {
    vi.stubGlobal("localStorage", createMemoryStorage())
    localStorage.setItem(AUTO_SAVE_LINKS_STORAGE_KEY, "false")
    const chooseLinks = vi.fn()
    const actions = { ...createLinkItemActions(), chooseLinks }
    const multiLinkItem: LinkListItem = {
      ...createQueuedItem(undefined),
      id: "multi-link-item",
      metadata: {
        ...createQueuedItem(undefined).metadata,
        extraction: {
          extractedLinks: [
            {
              id: "file-one",
              url: "https://media.example/one.mkv",
              label: "One.mkv",
              mediaNodeKind: "playable",
              type: "file",
            },
            {
              id: "file-two",
              url: "https://media.example/two.mkv",
              label: "Two.mkv",
              mediaNodeKind: "playable",
              type: "file",
            },
          ],
        },
      },
    }
    const renderGrid = (selectionFinalized?: boolean) =>
      render(
        <GallerySaveGrid
          groups={[
            {
              key: "item:multi-link-item",
              displayTitle: "Multi link item",
              artworkRequest: undefined,
              lastAddedAt: Date.now(),
              items: [
                {
                  ...multiLinkItem,
                  metadata: {
                    ...multiLinkItem.metadata,
                    extraction: {
                      ...multiLinkItem.metadata.extraction,
                      selectionFinalized,
                    },
                  },
                },
              ],
            },
          ]}
          actions={actions}
          extractingItems={new Set()}
          isHydrating={false}
          highlightedId={null}
          onOpenItem={vi.fn()}
          onOpenGroup={vi.fn()}
        />
      )

    const view = renderGrid(undefined)
    fireEvent.click(
      screen.getByRole("button", { name: "Choose links for Multi link item" })
    )
    expect(chooseLinks).toHaveBeenCalledTimes(1)

    view.rerender(
      <GallerySaveGrid
        groups={[
          {
            key: "item:multi-link-item",
            displayTitle: "Multi link item",
            artworkRequest: undefined,
            lastAddedAt: Date.now(),
            items: [
              {
                ...multiLinkItem,
                metadata: {
                  ...multiLinkItem.metadata,
                  extraction: {
                    ...multiLinkItem.metadata.extraction,
                    selectionFinalized: true,
                  },
                },
              },
            ],
          },
        ]}
        actions={actions}
        extractingItems={new Set()}
        isHydrating={false}
        highlightedId={null}
        onOpenItem={vi.fn()}
        onOpenGroup={vi.fn()}
      />
    )

    expect(
      screen.queryByRole("button", { name: "Choose links for Multi link item" })
    ).not.toBeInTheDocument()
    expect(chooseLinks).toHaveBeenCalledTimes(1)
    vi.unstubAllGlobals()
  })
})
