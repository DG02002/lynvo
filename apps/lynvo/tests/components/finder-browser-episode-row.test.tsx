import { fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { FinderBrowser } from "~/components/save-list/finder-browser"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import type {
  ExtractedLink,
  LinkViewItem,
  SavedLinkListItem,
} from "~/features/links/types"

import type { MediaArtworkRequest } from "../../shared/api-contracts"
import { createLinkItemActions } from "../support/link-item-actions"
import { renderWithMemoryRouter as render } from "../support/render-with-memory-router"
import { readJsonInitBody } from "../support/request-inspection"
import { SaveListSessionTestProvider } from "../support/save-list-session-provider"

interface MediaArtworkBatchRequest {
  readonly requests: readonly MediaArtworkRequest[]
}

const episodeFilename = "Sample.Series.Name.S01E01.1080p.PROV.WEB-DL.mkv"
const localStorageValues = new Map<string, string>()
const localStorageStub = {
  getItem: (key: string) => localStorageValues.get(key) ?? null,
  setItem: (key: string, value: string) => {
    localStorageValues.set(key, value)
  },
  clear: () => localStorageValues.clear(),
}

interface FinderBrowserHarnessProps {
  readonly items: readonly LinkViewItem[]
  readonly selectedItemUrl: string | null
  readonly onSelectedItemUrlChange: (url: string | null) => void
  readonly actions: LinkItemActions
  readonly extractingItems: Set<string>
  readonly highlightedId: string | null
  readonly isHydrating: boolean
  readonly shouldShowRowPosters?: boolean
}

const FinderBrowserHarness = ({
  items,
  selectedItemUrl,
  onSelectedItemUrlChange,
  actions,
  extractingItems,
  shouldShowRowPosters,
}: FinderBrowserHarnessProps) => {
  const item = items.find((candidate) => candidate.url === selectedItemUrl)
  if (!item) {
    return null
  }

  const savedItem: SavedLinkListItem = { ...item, kind: "saved" }
  return (
    <SaveListSessionTestProvider
      actions={actions}
      extractingItems={extractingItems}
      shouldShowRowPosters={shouldShowRowPosters}
    >
      <FinderBrowser
        item={savedItem}
        onExit={() => onSelectedItemUrlChange(null)}
      />
    </SaveListSessionTestProvider>
  )
}

const createMediaArtworkFetch = () =>
  vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    // SAFETY: the test fetch receives the JSON body produced by the artwork client
    const requestBody = readJsonInitBody(init) as MediaArtworkBatchRequest
    const results = requestBody.requests.map((request) => {
      if (request.requireExactTitleMatch) {
        return { posterPath: "/show-poster.jpg", genres: ["Drama"] }
      }
      if (request.episodeNumber === undefined) {
        return {}
      }
      return { stillPath: "/episode-1.jpg", episodeTitle: "Episode 1" }
    })
    return new Response(JSON.stringify({ results }), {
      headers: { "Content-Type": "application/json" },
    })
  })

const item: LinkViewItem = {
  kind: "saved",
  id: "sample-series-name",
  url: "https://media.example/sample-series-name",
  timestamp: Date.now(),
  title: "Sample Series Name",
  metadata: {
    schemaVersion: 3,
    source: { sourceName: "Streambox" },
    extraction: {
      extractedLinks: [
        {
          id: "sample-series-name-episode-1",
          url: "https://media.example/sample-series-name-episode-1",
          label: episodeFilename,
          mediaNodeKind: "playable",
          type: "file",
          size: "1.05 GB",
        },
      ],
    },
    playback: { openedUrls: [] },
  },
}

const movieItem: LinkViewItem = {
  ...item,
  id: "feature-movie",
  url: "https://media.example/feature-movie",
  title: "Feature (2026)",
  metadata: {
    ...item.metadata,
    extraction: {
      ...item.metadata.extraction,
      extractedLinks: [
        {
          id: "feature-movie-file",
          url: "https://media.example/feature-movie-file",
          label: "Feature.2026.1080p.mkv",
          mediaNodeKind: "playable",
          type: "file",
          size: "1.05 GB",
        },
      ],
    },
  },
}

const copyOnlyItem: LinkViewItem = {
  ...item,
  id: "copy-only-link",
  url: "https://media.example/copy-only-link",
  title: "Copy-only item",
  metadata: {
    ...item.metadata,
    extraction: {
      ...item.metadata.extraction,
      extractedLinks: [
        {
          id: "copy-only-file",
          url: "https://media.example/copy-only-file",
          label: "Copy-only file",
          mediaNodeKind: "playable",
          copyOnly: true,
          type: "file",
        },
      ],
    },
  },
}

// Golden fixture mirrored from a real saved link: a "New" wrapper whose only
// child is a mirror-classified resolvable season folder with playable episodes.
const wrappedSeasonItem: LinkViewItem = {
  ...item,
  id: "wrapped-season",
  url: "https://media.example/wrapped-season",
  title: "New",
  metadata: {
    ...item.metadata,
    extraction: {
      ...item.metadata.extraction,
      extractedLinks: [
        {
          nodeKey:
            "0:resolvable:wQbRWuzsoAF+I/pDt+v482JXM4hxqzdeWIC3p0CMHYgcKgF/fpGoSCPX4Z/tGj1M",
          nodeUrl:
            "https://media.example/wrapped-season/Stranger.Things.S05.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW/",
          label:
            "Stranger.Things.S05.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW",
          id: "wQbRWuzsoAF+I/pDt+v482JXM4hxqzdeWIC3p0CMHYgcKgF/fpGoSCPX4Z/tGj1M",
          type: "folder",
          mediaNodeKind: "resolvable",
          childrenResolved: true,
          children: [
            {
              nodeKey:
                "0:playable:cjut/qH6h6EZjdLd/9dJi2Hmz3h+S7Jf+ISEpCLeUeGafvSCiDsjKpVoYM4xVoBk",
              url: "https://media.example/wrapped-season/download-e1",
              label:
                "Stranger.Things.S05E01.Chapter.One.The.Crawl.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW.mkv",
              id: "cjut/qH6h6EZjdLd/9dJi2Hmz3h+S7Jf+ISEpCLeUeGafvSCiDsjKpVoYM4xVoBk",
              type: "file",
              size: "2.59 GB",
              mediaNodeKind: "playable",
            },
            {
              nodeKey: "3:playable:sorcerer-node-key",
              url: "https://media.example/wrapped-season/download-e4",
              label:
                "Stranger.Things.S05E04.Chapter.Four.Sorcerer.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW.mkv",
              id: "sorcerer-node-key",
              type: "file",
              size: "2.59 GB",
              mediaNodeKind: "playable",
            },
            {
              nodeKey:
                "1:playable:FM7PpwjPoqtYTlRNNFgru4jPM+pxOY3fLNOaWNSgSZZ4+NDQCeiJRPUbYjXgoT8k",
              url: "https://media.example/wrapped-season/download-e2",
              label:
                "Stranger.Things.S05E02.Chapter.Two.The.Vanishing.of.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW.mkv",
              id: "FM7PpwjPoqtYTlRNNFgru4jPM+pxOY3fLNOaWNSgSZZ4+NDQCeiJRPUbYjXgoT8k",
              type: "file",
              size: "2.59 GB",
              mediaNodeKind: "playable",
            },
          ],
        },
      ],
    },
  },
}

const createShowFolderItem = (title: string): LinkViewItem => {
  const slug = title.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")
  return {
    ...item,
    id: `${slug}-saved-link`,
    url: `https://media.example/${slug}`,
    title,
    metadata: {
      ...item.metadata,
      extraction: {
        ...item.metadata.extraction,
        extractedLinks: [
          {
            id: `${slug}-show-folder`,
            url: `https://media.example/${slug}/`,
            label: title,
            type: "folder",
            mediaNodeKind: "group",
            childrenResolved: true,
            children: [
              {
                id: `${slug}-season-01`,
                url: `https://media.example/${slug}/season-01/`,
                label: "Season 01",
                type: "folder",
                mediaNodeKind: "group",
                childrenResolved: true,
                children: [],
              },
            ],
          },
        ],
      },
    },
  }
}

const downloadsFolderItem: LinkViewItem = {
  ...item,
  id: "downloads-folder",
  url: "https://media.example/downloads",
  title: "Downloads",
  metadata: {
    ...item.metadata,
    extraction: {
      ...item.metadata.extraction,
      extractedLinks: [
        {
          id: "downloads-root",
          url: "https://media.example/downloads/",
          label: "Downloads",
          type: "folder",
          mediaNodeKind: "group",
          childrenResolved: true,
          children: [
            {
              id: "downloads-movie",
              url: "https://media.example/downloads/movie.mkv",
              label: "Example Movie (2020).mkv",
              type: "file",
              mediaNodeKind: "playable",
            },
            {
              id: "downloads-episode",
              url: "https://media.example/downloads/episode.mkv",
              label: "Example Show S01E01.mkv",
              type: "file",
              mediaNodeKind: "playable",
            },
          ],
        },
      ],
    },
  },
}

const createSampleShowEpisodeLink = (episodeNumber: number): ExtractedLink => ({
  id: `sample-show-s01e${episodeNumber}`,
  url: `https://media.example/sample-show-s01e${episodeNumber}`,
  label: `Sample Show (2024) - S01E${String(episodeNumber).padStart(2, "0")} - Episode ${episodeNumber} (1080p BluRay x265 Silence).mkv`,
  mediaNodeKind: "playable",
  type: "file",
})

const sampleShowSeasonItem: LinkViewItem = {
  ...item,
  id: "sample-show-season-one",
  url: "https://media.example/sample-show-season-one",
  title: "Sample Show (2024) Season 1 S01 (1080p BluRay x265 Silence)",
  metadata: {
    ...item.metadata,
    extraction: {
      ...item.metadata.extraction,
      extractedLinks: [
        {
          id: "sample-show-featurettes",
          url: "https://media.example/sample-show-featurettes",
          label: "Featurettes",
          mediaNodeKind: "resolvable",
          resolutionKind: "folder",
          type: "folder",
          childrenResolved: true,
          children: [],
        },
        ...Array.from({ length: 6 }, (_unusedValue, episodeIndex) =>
          createSampleShowEpisodeLink(episodeIndex + 1)
        ),
      ],
    },
  },
}

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollTo", {
    configurable: true,
    value: vi.fn(),
  })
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
})

describe("FinderBrowser episode rows", () => {
  it("does not offer player handoff for copy-only files", async () => {
    render(
      <FinderBrowserHarness
        items={[copyOnlyItem]}
        selectedItemUrl={copyOnlyItem.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
      />
    )

    fireEvent.click(
      screen.getByRole("button", { name: "Open menu for Copy-only file" })
    )

    expect(
      await screen.findByRole("menuitem", { name: "Copy link" })
    ).toBeVisible()
    expect(
      screen.queryByRole("menuitem", { name: "Open in" })
    ).not.toBeInTheDocument()
  })

  it.each(["Breaking Bad", "The Last of Us"])(
    "shows an exact-matched show poster for the %s folder",
    async (showTitle) => {
      const artworkFetch = createMediaArtworkFetch()
      vi.stubGlobal("fetch", artworkFetch)

      const itemWithShowFolder = createShowFolderItem(showTitle)
      const view = render(
        <FinderBrowserHarness
          items={[itemWithShowFolder]}
          selectedItemUrl={itemWithShowFolder.url}
          onSelectedItemUrlChange={vi.fn()}
          actions={createLinkItemActions()}
          extractingItems={new Set()}
          highlightedId={null}
          isHydrating={false}
          shouldShowRowPosters
        />
      )

      expect(
        screen.getByRole("heading", { name: showTitle })
      ).toBeInTheDocument()
      expect(
        await screen.findByAltText(`Artwork for ${showTitle}`)
      ).toHaveAttribute("src", expect.stringContaining("show-poster.jpg"))
      expect(
        view.container.querySelector(".save-list-group-artwork-frame")
      ).toBeInTheDocument()

      const artworkRequests = artworkFetch.mock.calls.flatMap(
        ([_input, requestInit]) => {
          // SAFETY: the test fetch receives the artwork client's JSON body.
          const requestBody = readJsonInitBody(
            requestInit
          ) as MediaArtworkBatchRequest
          return requestBody.requests
        }
      )
      expect(artworkRequests).toContainEqual({
        mediaKind: "tv",
        title: showTitle,
        requireExactTitleMatch: true,
      })
    }
  )

  it("does not request show artwork for a mixed Downloads folder", () => {
    const artworkFetch = createMediaArtworkFetch()
    vi.stubGlobal("fetch", artworkFetch)

    const view = render(
      <FinderBrowserHarness
        items={[downloadsFolderItem]}
        selectedItemUrl={downloadsFolderItem.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )

    expect(
      screen.getByRole("heading", { name: "Downloads" })
    ).toBeInTheDocument()
    expect(
      view.container.querySelector(".save-list-group-artwork-frame")
    ).not.toBeInTheDocument()
    expect(artworkFetch).not.toHaveBeenCalled()
  })

  it("hides the episode-name control for movie folders", () => {
    render(
      <FinderBrowserHarness
        items={[movieItem]}
        selectedItemUrl={movieItem.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )

    expect(
      screen.queryByRole("switch", { name: "Show episode names" })
    ).not.toBeInTheDocument()
    expect(screen.queryByText("Show episode names")).not.toBeInTheDocument()

    const headerMenu = screen.getByRole("button", {
      name: "Open menu for Feature (2026)",
    })
    const folderHeader = headerMenu.closest("header")
    expect(folderHeader).toHaveClass(
      "grid-cols-[4rem_minmax(0,1fr)_auto_4rem]",
      "md:grid-cols-[18rem_minmax(0,1fr)_auto_4rem]"
    )
    expect(headerMenu.parentElement).toHaveClass("col-start-4")
    expect(folderHeader?.lastElementChild).toBe(headerMenu.parentElement)
  })

  it("keeps the header menu right-aligned for long movie folder titles", () => {
    const longMovieTitle =
      "Feature (2026) — An Extremely Long Folder Title That Must Truncate In The Browser Header"
    render(
      <FinderBrowserHarness
        items={[{ ...movieItem, title: longMovieTitle }]}
        selectedItemUrl={movieItem.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )

    const headerMenu = screen.getByRole("button", {
      name: `Open menu for ${longMovieTitle}`,
    })
    const folderHeader = headerMenu.closest("header")
    expect(folderHeader).toHaveClass(
      "md:grid-cols-[18rem_minmax(0,1fr)_auto_4rem]"
    )
    expect(folderHeader?.lastElementChild).toBe(headerMenu.parentElement)
    expect(screen.getByRole("heading", { name: longMovieTitle })).toHaveClass(
      "hidden",
      "md:block"
    )
  })

  it("uses numbered episode names and inline source metadata for folder files", async () => {
    const view = render(
      <FinderBrowserHarness
        items={[item]}
        selectedItemUrl={item.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )

    const headerMenu = screen.getByRole("button", {
      name: "Open menu for Sample Series Name",
    })
    const folderHeader = headerMenu.closest("header")
    expect(folderHeader).toHaveClass(
      "grid-cols-[4rem_minmax(0,1fr)_auto_4rem]",
      "md:grid-cols-[18rem_minmax(0,1fr)_auto_4rem]",
      "lg:grid-cols-[22rem_minmax(0,1fr)_auto_4rem]"
    )
    expect(folderHeader?.lastElementChild).toBe(headerMenu.parentElement)
    expect(
      screen.getByRole("switch", { name: "Show episode names" })
    ).toBeInTheDocument()
    await screen.findByText("1. Episode 1")
    const sourceName = screen.getByText("Streambox")
    const fileSize = screen.getByText("1.05 GB")
    expect(sourceName.parentElement).toContainElement(fileSize)
    expect(sourceName.parentElement).toHaveTextContent("Streambox·1.05 GB")
    expect(screen.getAllByText("1.05 GB")).toHaveLength(1)
    const newBadges = screen.getAllByText("New")
    expect(newBadges).toHaveLength(2)
    expect(newBadges[0]?.parentElement).toHaveClass(
      "shrink-0",
      "self-center",
      "md:hidden"
    )
    await waitFor(() => {
      const episodeImage = view.container.querySelector(
        'img[src*="episode-1.jpg"]'
      )
      expect(episodeImage?.closest(".hidden")).toBeNull()
    })
  })

  it("renders a one-season folder with the season poster panel", async () => {
    const view = render(
      <FinderBrowserHarness
        items={[item]}
        selectedItemUrl={item.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )

    expect(
      screen.getByRole("heading", { name: "Sample Series Name S01" })
    ).toBeInTheDocument()
    expect(await screen.findByText("No poster found")).toBeInTheDocument()
    expect(
      view.container.querySelector(".save-list-group-artwork-frame")
    ).toBeInTheDocument()
  })

  it("uses the compatible saved title in the FinderBrowser season header", () => {
    const savedTitleItem: LinkViewItem = {
      ...item,
      title: "The Sample Series Name (2024)",
    }

    render(
      <FinderBrowserHarness
        items={[savedTitleItem]}
        selectedItemUrl={savedTitleItem.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )

    expect(
      screen.getByRole("heading", {
        name: "The Sample Series Name (2024) S01",
      })
    ).toBeInTheDocument()
  })

  it("keeps the mobile New badge below filenames when episode names are off", async () => {
    render(
      <FinderBrowserHarness
        items={[item]}
        selectedItemUrl={item.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )

    fireEvent.click(screen.getByRole("switch", { name: "Show episode names" }))
    await screen.findByText(episodeFilename)

    const [mobileNewBadge] = screen.getAllByText("New")
    expect(mobileNewBadge).toHaveClass("ms-auto", "md:hidden")
    expect(mobileNewBadge?.parentElement).not.toHaveClass("self-center")
  })

  it("descends through a single season-folder wrapper into the season view", async () => {
    render(
      <FinderBrowserHarness
        items={[wrappedSeasonItem]}
        selectedItemUrl={wrappedSeasonItem.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )

    expect(
      screen.getByRole("heading", { name: "Stranger Things S05" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("switch", { name: "Show episode names" })
    ).toBeInTheDocument()
    expect(
      await screen.findByRole("button", { name: "1. Episode 1, new" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "2. Episode 1, new" })
    ).toBeInTheDocument()
  })

  it("keeps the season view when sidecar files ride along", () => {
    const seasonWithSidecarsItem: LinkViewItem = {
      ...item,
      metadata: {
        ...item.metadata,
        extraction: {
          ...item.metadata.extraction,
          extractedLinks: [
            ...item.metadata.extraction.extractedLinks,
            {
              id: "sample-series-name-subtitle",
              url: "https://media.example/sample-series-name-subtitle",
              label: "Sample.Series.Name.S01E01.1080p.PROV.WEB-DL.srt",
              mediaNodeKind: "playable",
              type: "file",
              size: "48 KB",
            },
            {
              id: "sample-series-name-poster",
              url: "https://media.example/sample-series-name-poster",
              label: "poster.jpg",
              mediaNodeKind: "playable",
              type: "file",
              size: "220 KB",
            },
          ],
        },
      },
    }

    render(
      <FinderBrowserHarness
        items={[seasonWithSidecarsItem]}
        selectedItemUrl={seasonWithSidecarsItem.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )

    expect(
      screen.getByRole("heading", { name: "Sample Series Name S01" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("switch", { name: "Show episode names" })
    ).toBeInTheDocument()
  })

  it("keeps episode stills when a season includes a featurette folder", async () => {
    const artworkFetch = createMediaArtworkFetch()
    vi.stubGlobal("fetch", artworkFetch)

    const view = render(
      <FinderBrowserHarness
        items={[sampleShowSeasonItem]}
        selectedItemUrl={sampleShowSeasonItem.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )

    expect(
      screen.getByRole("heading", { name: "Sample Show (2024) S01" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("switch", { name: "Show episode names" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Featurettes, new" })
    ).toBeVisible()
    expect(
      await screen.findByRole("button", { name: "1. Episode 1, new" })
    ).toBeVisible()

    await waitFor(() => {
      const artworkRequests = artworkFetch.mock.calls.flatMap(
        ([_input, requestInit]) => {
          // SAFETY: the test fetch receives the JSON body produced by the artwork client
          const requestBody = readJsonInitBody(
            requestInit
          ) as MediaArtworkBatchRequest
          return requestBody.requests
        }
      )
      expect(artworkRequests).not.toContainEqual(
        expect.objectContaining({ title: "Featurettes" })
      )
      expect(
        view.container.querySelector('img[src*="episode-1.jpg"]')
      ).toBeInTheDocument()
    })
  })

  it("shows a text placeholder for episodes TMDB has no still for instead of the season poster", async () => {
    // The show name is unique to this test: the artwork cache outlives each test.
    const harborLightsItem: LinkViewItem = {
      ...sampleShowSeasonItem,
      id: "harbor-lights-season-two",
      url: "https://media.example/harbor-lights-season-two",
      title: "Harbor Lights (2019) Season 2 S02 (1080p BluRay x265 Silence)",
      metadata: {
        ...sampleShowSeasonItem.metadata,
        extraction: {
          ...sampleShowSeasonItem.metadata.extraction,
          extractedLinks: [1, 2].map((episodeNumber): ExtractedLink => ({
            id: `harbor-lights-s02e0${episodeNumber}`,
            url: `https://media.example/harbor-lights-s02e0${episodeNumber}`,
            label: `Harbor Lights (2019) - S02E0${episodeNumber} - Episode ${episodeNumber} (1080p BluRay x265 Silence).mkv`,
            mediaNodeKind: "playable",
            type: "file",
          })),
        },
      },
    }
    const artworkFetch = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        // SAFETY: the test fetch receives the JSON body produced by the artwork client
        const requestBody = readJsonInitBody(init) as MediaArtworkBatchRequest
        const results = requestBody.requests.map((request) =>
          request.episodeNumber === undefined
            ? {}
            : {
                posterPath: "/season-poster.jpg",
                episodeTitle: `Found ${request.episodeNumber}`,
                identity: { providerId: 207468, title: "Harbor Lights" },
              }
        )
        return new Response(JSON.stringify({ results }), {
          headers: { "Content-Type": "application/json" },
        })
      }
    )
    vi.stubGlobal("fetch", artworkFetch)

    const view = render(
      <FinderBrowserHarness
        items={[harborLightsItem]}
        selectedItemUrl={harborLightsItem.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )

    await waitFor(() => {
      expect(screen.getAllByText("No episode image")).toHaveLength(2)
    })
    expect(
      view.container.querySelector('img[src*="season-poster.jpg"]')
    ).toBeNull()
  })

  it("keeps the fallback icon, not the text or a poster, for episodes TMDB does not know", async () => {
    // The show name is unique to this test: the artwork cache outlives each test.
    const unknownShowItem: LinkViewItem = {
      ...sampleShowSeasonItem,
      id: "unknown-show-season-two",
      url: "https://media.example/unknown-show-season-two",
      title: "Lantern Coast (2021) Season 2 S02 (1080p BluRay x265 Silence)",
      metadata: {
        ...sampleShowSeasonItem.metadata,
        extraction: {
          ...sampleShowSeasonItem.metadata.extraction,
          extractedLinks: [1].map((episodeNumber): ExtractedLink => ({
            id: `lantern-coast-s02e0${episodeNumber}`,
            url: `https://media.example/lantern-coast-s02e0${episodeNumber}`,
            label: `Lantern Coast (2021) - S02E0${episodeNumber} - Episode ${episodeNumber} (1080p BluRay x265 Silence).mkv`,
            mediaNodeKind: "playable",
            type: "file",
          })),
        },
      },
    }
    const artworkFetch = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        // SAFETY: the test fetch receives the JSON body produced by the artwork client
        const requestBody = readJsonInitBody(init) as MediaArtworkBatchRequest
        const results = requestBody.requests.map((request) =>
          request.episodeNumber === undefined
            ? {}
            : {
                posterPath: "/season-poster.jpg",
                identity: { providerId: 318001, title: "Lantern Coast" },
              }
        )
        return new Response(JSON.stringify({ results }), {
          headers: { "Content-Type": "application/json" },
        })
      }
    )
    vi.stubGlobal("fetch", artworkFetch)

    const view = render(
      <FinderBrowserHarness
        items={[unknownShowItem]}
        selectedItemUrl={unknownShowItem.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )

    await waitFor(() => {
      expect(artworkFetch).toHaveBeenCalled()
      expect(view.container.querySelector(".loading-skeleton-pulse")).toBeNull()
    })
    expect(screen.queryByText("No episode image")).not.toBeInTheDocument()
    expect(
      view.container.querySelector('img[src*="season-poster.jpg"]')
    ).toBeNull()
  })

  it("descends once an unresolved item resolves after the page opens", async () => {
    const unresolvedItem: LinkViewItem = {
      ...wrappedSeasonItem,
      metadata: {
        ...wrappedSeasonItem.metadata,
        extraction: {
          ...wrappedSeasonItem.metadata.extraction,
          extractedLinks: [
            {
              nodeKey:
                "0:resolvable:wQbRWuzsoAF+I/pDt+v482JXM4hxqzdeWIC3p0CMHYgcKgF/fpGoSCPX4Z/tGj1M",
              nodeUrl:
                "https://media.example/wrapped-season/Stranger.Things.S05.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW/",
              label:
                "Stranger.Things.S05.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW",
              id: "wQbRWuzsoAF+I/pDt+v482JXM4hxqzdeWIC3p0CMHYgcKgF/fpGoSCPX4Z/tGj1M",
              type: "folder",
              mediaNodeKind: "resolvable",
            },
          ],
        },
      },
    }
    const resolvedItem = wrappedSeasonItem

    const view = render(
      <FinderBrowserHarness
        items={[unresolvedItem]}
        selectedItemUrl={unresolvedItem.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )
    expect(
      screen.queryByRole("heading", { name: "Stranger Things S05" })
    ).not.toBeInTheDocument()

    view.rerender(
      <FinderBrowserHarness
        items={[resolvedItem]}
        selectedItemUrl={resolvedItem.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )

    expect(
      await screen.findByRole("heading", { name: "Stranger Things S05" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("switch", { name: "Show episode names" })
    ).toBeInTheDocument()
  })

  it("keeps the folder tree for folders mixing seasons", () => {
    const mixedSeasonsItem: LinkViewItem = {
      ...item,
      metadata: {
        ...item.metadata,
        extraction: {
          ...item.metadata.extraction,
          extractedLinks: [
            ...item.metadata.extraction.extractedLinks,
            {
              id: "sample-series-name-s02e01",
              url: "https://media.example/sample-series-name-s02e01",
              label: "Sample.Series.Name.S02E01.1080p.PROV.WEB-DL.mkv",
              mediaNodeKind: "playable",
              type: "file",
              size: "1.05 GB",
            },
          ],
        },
      },
    }

    render(
      <FinderBrowserHarness
        items={[mixedSeasonsItem]}
        selectedItemUrl={mixedSeasonsItem.url}
        onSelectedItemUrlChange={vi.fn()}
        actions={createLinkItemActions()}
        extractingItems={new Set()}
        highlightedId={null}
        isHydrating={false}
        shouldShowRowPosters
      />
    )

    const headerMenu = screen.getByRole("button", {
      name: "Open menu for Sample Series Name",
    })
    const folderHeader = headerMenu.closest("header")
    expect(folderHeader).toHaveClass(
      "md:grid-cols-[18rem_minmax(0,1fr)_auto_4rem]"
    )
    expect(
      screen.queryByRole("heading", { name: "Sample Series Name S01" })
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Sample Series Name" })
    ).toBeInTheDocument()
  })
})
