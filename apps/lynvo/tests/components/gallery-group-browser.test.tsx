import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { GalleryGroupBrowser as GalleryGroupBrowserView } from "~/components/save-list/gallery-group-browser"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import type { GalleryGroup } from "~/features/links/media-artwork"
import type { ExtractedLink, LinkListItem } from "~/features/links/types"

import type { MediaArtworkRequest } from "../../shared/api-contracts"
import { createLinkItemActions } from "../support/link-item-actions"
import { readJsonInitBody } from "../support/request-inspection"
import { SaveListSessionTestProvider } from "../support/save-list-session-provider"

interface GalleryGroupBrowserHarnessProps {
  readonly group: GalleryGroup
  readonly actions: LinkItemActions
  readonly extractingItems: Set<string>
  readonly currentTimeMs?: number
  readonly onExit: () => void
  readonly onOpenItem: (itemUrl: string) => void
}

const GalleryGroupBrowser = ({
  group,
  actions,
  extractingItems,
  currentTimeMs,
  onExit,
  onOpenItem,
}: GalleryGroupBrowserHarnessProps) => (
  <SaveListSessionTestProvider
    actions={actions}
    extractingItems={extractingItems}
  >
    <GalleryGroupBrowserView
      group={group}
      currentTimeMs={currentTimeMs}
      onExit={onExit}
      onOpenItem={onOpenItem}
    />
  </SaveListSessionTestProvider>
)

interface MediaArtworkBatchRequest {
  readonly requests: ReadonlyArray<MediaArtworkRequest>
}

const episodeFilename =
  "Sample.Series.Sample-Arc.War.S04E01.TAG.OF.TAGS.1080p.mkv"
const localStorageValues = new Map<string, string>()
const localStorageStub = {
  getItem: (key: string) => localStorageValues.get(key) ?? null,
  setItem: (key: string, value: string) => {
    localStorageValues.set(key, value)
  },
  clear: () => localStorageValues.clear(),
}

const createMediaArtworkFetch = () =>
  vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    // SAFETY: requests are serialized by the real artwork client.
    const requestBody = readJsonInitBody(init) as MediaArtworkBatchRequest
    const results = requestBody.requests.map((request) =>
      request.episodeNumber === undefined
        ? {
            posterPath: "/season-poster.jpg",
            genres: ["Crime", "Drama"],
            contentRating: "TV-MA",
            identity: { providerId: 1, title: "Sample", year: 2004 },
          }
        : {
            stillPath: `/episode-still-${request.episodeNumber}.jpg`,
            episodeTitle:
              request.episodeNumber === 1
                ? "The Sample Battle"
                : `Episode ${request.episodeNumber}`,
          }
    )
    return new Response(JSON.stringify({ results }), {
      headers: { "Content-Type": "application/json" },
    })
  })

const createEpisodeItem = (
  itemId = "sample-episode-1",
  filename = episodeFilename
): LinkListItem => ({
  kind: "saved",
  id: itemId,
  url: `https://media.example/${itemId}`,
  timestamp: Date.now(),
  title: filename,
  metadata: {
    schemaVersion: 3,
    source: { sourceName: "StreamLive" },
    extraction: {
      extractedLinks: [
        {
          id: "sample-episode-1-link",
          url: "https://media.example/sample-episode-1.mkv",
          label: filename,
          type: "file",
          mediaNodeKind: "playable",
          size: "597.62 MB",
        },
      ],
    },
    playback: { openedUrls: [] },
  },
})

const createFolderItem = (
  itemId: string,
  title: string,
  extractedLinks: Array<ExtractedLink>
): LinkListItem => ({
  kind: "saved",
  id: itemId,
  url: `https://media.example/${itemId}`,
  timestamp: Date.now(),
  title,
  metadata: {
    schemaVersion: 3,
    source: { sourceName: "StreamLive" },
    extraction: { extractedLinks },
    playback: { openedUrls: [] },
  },
})

const renderBrowser = (
  items: ReadonlyArray<LinkListItem> = [createEpisodeItem()],
  overrides: { actions?: LinkItemActions; onExit?: () => void } = {}
) => {
  const actions = overrides.actions ?? createLinkItemActions()
  const onExit = overrides.onExit ?? vi.fn()
  const view = render(
    <GalleryGroupBrowser
      group={{
        key: "tv:sample series sample arc::S04",
        displayTitle: "Sample Series Sample Arc S04",
        artworkRequest: {
          mediaKind: "tv",
          title: "Sample Series Sample Arc",
          seasonNumber: 4,
        },
        lastAddedAt: Date.now(),
        items,
      }}
      actions={actions}
      extractingItems={new Set()}
      onExit={onExit}
      onOpenItem={vi.fn()}
    />
  )
  return { ...view, actions, onExit }
}

const renderNonEpisodeGroupBrowser = () =>
  render(
    <GalleryGroupBrowser
      group={{
        key: "folder:ordinary-downloads",
        displayTitle: "Ordinary Downloads",
        lastAddedAt: Date.now(),
        items: [createEpisodeItem("ordinary-download", "downloaded-video.mkv")],
      }}
      actions={createLinkItemActions()}
      extractingItems={new Set()}
      onExit={vi.fn()}
      onOpenItem={vi.fn()}
    />
  )

beforeEach(() => {
  localStorageValues.clear()
  vi.stubGlobal("localStorage", localStorageStub)
  vi.stubGlobal("fetch", createMediaArtworkFetch())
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
  localStorageValues.clear()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe("GalleryGroupBrowser", () => {
  it("hides episode names for non-episodic groups", () => {
    renderNonEpisodeGroupBrowser()

    expect(
      screen.queryByRole("switch", { name: "Show episode names" })
    ).not.toBeInTheDocument()
    expect(screen.getByText("downloaded-video.mkv")).toBeInTheDocument()
    expect(screen.getByRole("banner").children).toHaveLength(3)
    expect(
      screen.getByRole("button", { name: "downloaded-video.mkv, new" })
        .parentElement
    ).not.toHaveClass("flex-col")
  })

  it("scrolls artwork and rows together in one mobile content column", async () => {
    const view = renderBrowser()

    const contentColumn = screen.getByRole("banner").nextElementSibling
    expect(contentColumn).toHaveClass(
      "flex-col",
      "overflow-y-auto",
      "md:grid",
      "md:overflow-visible"
    )
    const listColumn = contentColumn?.lastElementChild
    expect(listColumn).toHaveClass("md:overflow-y-auto")
    expect(listColumn).not.toHaveClass("overflow-y-auto")
    const artworkFrame = view.container.querySelector(
      ".save-list-group-artwork-frame"
    )
    expect(artworkFrame?.parentElement).toHaveClass("max-w-60", "md:max-w-none")
    // The panel keeps the genres and the TMDB attribution under the poster.
    expect(await screen.findByText("Crime · Drama")).toBeVisible()
    expect(screen.getByText("TV-MA")).toBeVisible()
    expect(screen.getByAltText("The Movie Database (TMDB)")).toBeInTheDocument()
    expect(screen.queryByText(/^Artwork:/)).not.toBeInTheDocument()
  })

  it("shows episode names by default and keeps filenames opt-in", async () => {
    const view = renderBrowser()

    const groupHeading = screen.getByRole("heading", {
      level: 1,
      name: "Sample Series Sample Arc S04",
    })
    expect(groupHeading).toBeInTheDocument()
    expect(groupHeading).toHaveClass("hidden", "md:block")
    expect(screen.getByRole("banner")).toHaveClass(
      "grid-cols-[4rem_minmax(0,1fr)_auto_4rem]",
      "md:grid-cols-[18rem_minmax(0,1fr)_auto_4rem]",
      "lg:grid-cols-[22rem_minmax(0,1fr)_auto_4rem]"
    )
    expect(screen.getAllByRole("button", { name: "Back" })).not.toHaveLength(0)
    await screen.findByText("1. The Sample Battle")
    expect(screen.queryByText(episodeFilename)).not.toBeInTheDocument()
    await waitFor(() => {
      const episodeImage = view.container.querySelector(
        'img[src*="episode-still-1.jpg"]'
      )
      expect(episodeImage).toBeInTheDocument()
      const stillSlot = episodeImage?.closest('span[class="block shrink-0"]')
      expect(stillSlot).toBeInTheDocument()
      expect(stillSlot).not.toHaveClass("hidden")
    })
    expect(
      screen.getByRole("button", { name: "1. The Sample Battle, new" })
        .parentElement
    ).toHaveClass("relative", "flex-col", "md:flex-row")
    const rowMenus = screen.getAllByRole("button", {
      name: `Open menu for ${episodeFilename}`,
    })
    expect(rowMenus).toHaveLength(2)
    expect(rowMenus[0]?.parentElement).toHaveClass("md:hidden")
    expect(rowMenus[1]?.parentElement).toHaveClass("hidden", "md:flex")
    const episodeNamesSwitch = screen.getByRole("switch", {
      name: "Show episode names",
    })
    expect(episodeNamesSwitch).toBeInTheDocument()
    expect(episodeNamesSwitch).toHaveAttribute("aria-checked", "true")
    expect(screen.getByText("Show episode names").parentElement).toHaveClass(
      "text-base",
      "text-foreground"
    )
    expect(
      screen.getByText("Show episode names").parentElement
    ).not.toHaveClass("text-muted-foreground")
  })

  it("lets users switch gallery rows to filenames", async () => {
    renderBrowser()

    const episodeNamesSwitch = screen.getByRole("switch", {
      name: "Show episode names",
    })
    fireEvent.click(episodeNamesSwitch)

    expect(episodeNamesSwitch).toHaveAttribute("aria-checked", "false")
    await screen.findByText(episodeFilename)
    expect(screen.queryByText("1. The Sample Battle")).not.toBeInTheDocument()
    const [mobileNewBadge] = screen.getAllByText("New")
    expect(mobileNewBadge).toHaveClass("ms-auto", "md:hidden")
    expect(mobileNewBadge?.parentElement).not.toHaveClass("self-center")
  })

  it("sorts gallery episode rows by their numeric episode number", async () => {
    const view = renderBrowser([
      createEpisodeItem(
        "sample-episode-9",
        episodeFilename
          .replace("Sample.Series", "[SubsPlease] Sample.Series")
          .replace("S04E01", "S04E09")
      ),
      createEpisodeItem("sample-episode-1", episodeFilename),
      createEpisodeItem(
        "sample-episode-2",
        episodeFilename.replace("S04E01", "S04E02")
      ),
    ])
    await waitFor(() => {
      const episodeRowLabels = [
        ...view.container.querySelectorAll("button[aria-label]"),
      ].flatMap((button) => {
        const label = button.getAttribute("aria-label")
        return label?.includes("Episode") ||
          label === "1. The Sample Battle, new"
          ? [label]
          : []
      })

      expect(episodeRowLabels).toEqual([
        "1. The Sample Battle, new",
        "2. Episode 2, new",
        "9. Episode 9, new",
      ])
    })
  })

  it("uses season artwork for a season folder and keeps loose episode stills", async () => {
    const folderItem = createFolderItem(
      "season-folder",
      "Sample Series Sample Arc S04",
      [
        {
          id: "season-folder-link-1",
          url: "https://media.example/season-folder/e1.mkv",
          label: episodeFilename,
          type: "file",
          mediaNodeKind: "playable",
          size: "597.62 MB",
        },
        {
          id: "season-folder-link-2",
          url: "https://media.example/season-folder/e2.mkv",
          label: episodeFilename.replace("S04E01", "S04E02"),
          type: "file",
          mediaNodeKind: "playable",
          size: "597.62 MB",
        },
      ]
    )
    renderBrowser([
      createEpisodeItem(
        "sample-episode-3",
        episodeFilename.replace("S04E01", "S04E03")
      ),
      folderItem,
    ])

    expect(
      screen.getByRole("switch", { name: "Show episode names" })
    ).toBeInTheDocument()
    const folderRow = screen.getByRole("button", {
      name: "Sample Series Sample Arc Season 4, new",
    }).parentElement
    const episodeRow = (await screen.findByRole("button", { name: /^3\./ }))
      .parentElement
    await waitFor(() => {
      expect(
        folderRow?.querySelector('img:not([aria-hidden="true"])')
      ).toHaveAttribute("src", expect.stringContaining("season-poster.jpg"))
      expect(
        episodeRow?.querySelector('img:not([aria-hidden="true"])')
      ).toHaveAttribute("src", expect.stringContaining("episode-still-3.jpg"))
    })
    expect(
      folderRow?.querySelector('img[src*="episode-still-1.jpg"]')
    ).not.toBeInTheDocument()
  })

  it("shows a text placeholder for a loose episode TMDB has no still for, not the season poster", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        // SAFETY: requests are serialized by the real artwork client.
        const requestBody = readJsonInitBody(init) as MediaArtworkBatchRequest
        const results = requestBody.requests.map((request) =>
          request.episodeNumber === undefined
            ? { posterPath: "/season-poster.jpg" }
            : {
                posterPath: "/season-poster.jpg",
                episodeTitle: "The Seventh",
                identity: { providerId: 1, title: "Sample Series Sample Arc" },
              }
        )
        return new Response(JSON.stringify({ results }), {
          headers: { "Content-Type": "application/json" },
        })
      })
    )
    renderBrowser([
      createEpisodeItem(
        "sample-episode-7",
        episodeFilename.replace("S04E01", "S04E07")
      ),
    ])

    const episodeRow = (await screen.findByRole("button", { name: /^7\./ }))
      .parentElement
    await waitFor(() => {
      expect(episodeRow).toHaveTextContent("No episode image")
    })
    expect(
      episodeRow?.querySelector('img[src*="season-poster.jpg"]')
    ).not.toBeInTheDocument()
  })

  it("keeps the fallback icon, not the text or a poster, for a loose episode TMDB does not know", async () => {
    const artworkFetch = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        // SAFETY: requests are serialized by the real artwork client.
        const requestBody = readJsonInitBody(init) as MediaArtworkBatchRequest
        const results = requestBody.requests.map((request) =>
          request.episodeNumber === undefined
            ? { posterPath: "/season-poster.jpg" }
            : {
                posterPath: "/season-poster.jpg",
                identity: { providerId: 1, title: "Sample Series Sample Arc" },
              }
        )
        return new Response(JSON.stringify({ results }), {
          headers: { "Content-Type": "application/json" },
        })
      }
    )
    vi.stubGlobal("fetch", artworkFetch)
    renderBrowser([
      createEpisodeItem(
        "sample-episode-7",
        episodeFilename.replace("S04E01", "S04E08")
      ),
    ])

    const episodeRow = (await screen.findByRole("button", { name: /^8\./ }))
      .parentElement
    await waitFor(() => {
      expect(artworkFetch).toHaveBeenCalled()
      expect(episodeRow?.querySelector(".loading-skeleton-pulse")).toBeNull()
    })
    expect(episodeRow).not.toHaveTextContent("No episode image")
    expect(
      episodeRow?.querySelector('img[src*="season-poster.jpg"]')
    ).not.toBeInTheDocument()
  })

  it("keeps episode stills when a group item contains only folder children", async () => {
    const folderItem = createFolderItem(
      "series-folder",
      "Sample Series Sample Arc",
      [
        {
          id: "season-one-folder",
          url: "https://media.example/series-folder/season-1",
          label: "Season 01",
          type: "folder",
          mediaNodeKind: "group",
        },
        {
          id: "season-two-folder",
          url: "https://media.example/series-folder/season-2",
          label: "Season 02",
          type: "folder",
          mediaNodeKind: "group",
        },
      ]
    )
    renderBrowser([
      folderItem,
      createEpisodeItem(
        "sample-episode-3",
        episodeFilename.replace("S04E01", "S04E03")
      ),
    ])

    expect(
      screen.getByRole("switch", { name: "Show episode names" })
    ).toBeInTheDocument()
    const folderRow = screen.getByRole("button", {
      name: "Sample Series Sample Arc, new",
    }).parentElement
    const episodeRow = (await screen.findByRole("button", { name: /^3\./ }))
      .parentElement
    await waitFor(() => {
      expect(
        episodeRow?.querySelector('img:not([aria-hidden="true"])')
      ).toHaveAttribute("src", expect.stringContaining("episode-still-3.jpg"))
    })
    expect(folderRow?.querySelector('[role="img"]')).not.toBeInTheDocument()
  })

  it("falls back to the folder icon when season artwork is unavailable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ results: [{}] }), {
            headers: { "Content-Type": "application/json" },
          })
      )
    )
    renderBrowser([
      createFolderItem(
        "season-folder-without-artwork",
        "Unique Empty Artwork Series S19",
        []
      ),
    ])

    const folderRow = screen.getByRole("button", {
      name: "Unique Empty Artwork Series S19, new",
    }).parentElement
    const artworkFrame = folderRow?.querySelector('[role="img"]')
    await waitFor(() => {
      expect(artworkFrame?.querySelector("svg")).toBeInTheDocument()
    })
    expect(
      artworkFrame?.querySelector('img[src*="season-poster.jpg"]')
    ).not.toBeInTheDocument()
  })

  it("keeps artwork picking and refreshing off group rows for direct media items", async () => {
    const episodeItem = createEpisodeItem()
    episodeItem.metadata.source.pluginId = "direct-media"
    // The shared factory omits setArtwork; including it here proves the row
    // hides the action because of the row, not the missing capability.
    const setArtwork = vi.fn()
    const { actions } = renderBrowser([episodeItem], {
      actions: createLinkItemActions({ setArtwork }),
    })

    fireEvent.click(
      screen.getAllByRole("button", {
        name: `Open menu for ${episodeFilename}`,
      })[0]
    )
    await waitFor(() => {
      expect(screen.getByRole("menu")).toBeVisible()
    })

    // The library card owns the artwork pick, and a Direct Media item is its
    // own playable link, so neither action belongs on a group row.
    expect(
      screen.queryByRole("menuitem", { name: "Change artwork" })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("menuitem", { name: "Refresh" })
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole("menuitem", { name: "Copy Source link" })
    ).toBeInTheDocument()
    expect(actions.setArtwork).not.toHaveBeenCalled()
  })

  it("removes every group item after a delete-all confirmation", async () => {
    const { actions, onExit } = renderBrowser(
      [
        createEpisodeItem("sample-episode-1", episodeFilename),
        createEpisodeItem(
          "sample-episode-2",
          episodeFilename.replace("S04E01", "S04E02")
        ),
      ],
      { actions: createLinkItemActions(), onExit: vi.fn() }
    )

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open menu for Sample Series Sample Arc S04",
      })
    )
    await waitFor(() => {
      expect(screen.getByRole("menu")).toBeVisible()
    })
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete all" }))

    const confirmDialog = await screen.findByRole("alertdialog")
    expect(confirmDialog).toHaveTextContent("Remove 2 items from your library?")
    fireEvent.click(
      within(confirmDialog).getByRole("button", { name: "Delete all" })
    )

    expect(actions.removeMany).toHaveBeenCalledTimes(1)
    expect(actions.removeMany).toHaveBeenCalledWith([
      {
        url: "https://media.example/sample-episode-1",
        id: "sample-episode-1",
      },
      {
        url: "https://media.example/sample-episode-2",
        id: "sample-episode-2",
      },
    ])
    expect(actions.remove).not.toHaveBeenCalled()
    expect(onExit).toHaveBeenCalledTimes(1)
  })
})
