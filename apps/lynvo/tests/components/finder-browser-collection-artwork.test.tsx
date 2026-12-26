import { act, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { FinderBrowser } from "~/components/save-list/finder-browser"
import type { ExtractedLink, SavedLinkListItem } from "~/features/links/types"
import { MEDIA_ARTWORK_FLUSH_DELAY_MS } from "~/lib/constants"

import type {
  MediaArtworkRequest,
  MediaArtworkResult,
} from "../../shared/api-contracts"
import { createLinkItemActions } from "../support/link-item-actions"
import { renderWithMemoryRouter as render } from "../support/render-with-memory-router"
import { readJsonInitBody } from "../support/request-inspection"
import { SaveListSessionTestProvider } from "../support/save-list-session-provider"

interface MediaArtworkBatchRequest {
  readonly requests: ReadonlyArray<MediaArtworkRequest>
}

const localStorageValues = new Map<string, string>()
const localStorageStub = {
  getItem: (key: string) => localStorageValues.get(key) ?? null,
  setItem: (key: string, value: string) => {
    localStorageValues.set(key, value)
  },
  clear: () => localStorageValues.clear(),
}

const fileLink = (label: string): ExtractedLink => ({
  id: label,
  url: `https://media.example/${encodeURIComponent(label)}`,
  label,
  mediaNodeKind: "playable",
  type: "file",
})

const franchiseItem: SavedLinkListItem = {
  kind: "saved",
  id: "harry-potter-octalogy",
  url: "https://media.example/harry-potter-octalogy",
  timestamp: 1_700_000_000_000,
  title: "Harry Potter Octalogy (2001-2011) 2160p BluRay",
  metadata: {
    schemaVersion: 3,
    source: { sourceName: "Streambox" },
    extraction: {
      extractedLinks: [
        fileLink(
          "1. Harry Potter and the Philosopher's Stone (2001) 2160p BluRay 4K SDR 10bit HEVC.mkv"
        ),
        fileLink("2. Harry Potter and the Chamber of Secrets (2002) 2160p.mkv"),
        fileLink(
          "3. Harry Potter and the Prisoner of Azkaban (2004) 2160p.mkv"
        ),
      ],
    },
    playback: { openedUrls: [] },
  },
}

// Lookups are memoized per request for the whole module, so a test that needs
// its own lookup uses films no other test requests.
const otherFranchiseItem: SavedLinkListItem = {
  ...franchiseItem,
  id: "sample-saga",
  url: "https://media.example/sample-saga",
  title: "Sample Saga",
  metadata: {
    ...franchiseItem.metadata,
    extraction: {
      extractedLinks: [
        fileLink("Sample Saga Part One (2010) 1080p.mkv"),
        fileLink("Sample Saga Part Two (2012) 1080p.mkv"),
      ],
    },
  },
}

const singleTitleItem: SavedLinkListItem = {
  ...franchiseItem,
  id: "single-title-folder",
  url: "https://media.example/single-title-folder",
  title: "Sample Film",
  metadata: {
    ...franchiseItem.metadata,
    extraction: {
      extractedLinks: [
        fileLink("Sample Film (2001) 1080p.mkv"),
        fileLink("Sample Film (2001) 2160p.mkv"),
      ],
    },
  },
}

const createCollectionArtworkFetch = (collectionResult: MediaArtworkResult) =>
  vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    // SAFETY: the test fetch receives the JSON body produced by the artwork client
    const requestBody = readJsonInitBody(init) as MediaArtworkBatchRequest
    const results = requestBody.requests.map((request) =>
      request.collectionMembers === undefined ? {} : collectionResult
    )
    return new Response(JSON.stringify({ results }), {
      headers: { "Content-Type": "application/json" },
    })
  })

const requestedArtwork = (artworkFetch: ReturnType<typeof vi.fn>) =>
  artworkFetch.mock.calls.flatMap(([_input, requestInit]) => {
    // SAFETY: the test fetch receives the artwork client's JSON body.
    const requestBody = readJsonInitBody(
      requestInit
    ) as MediaArtworkBatchRequest
    return requestBody.requests
  })

const renderFolder = (item: SavedLinkListItem, shouldShowRowPosters: boolean) =>
  render(
    <SaveListSessionTestProvider
      actions={createLinkItemActions()}
      extractingItems={new Set()}
      shouldShowRowPosters={shouldShowRowPosters}
    >
      <FinderBrowser item={item} onExit={() => undefined} />
    </SaveListSessionTestProvider>
  )

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollTo", {
    configurable: true,
    value: vi.fn(),
  })
  localStorageValues.clear()
  vi.stubGlobal("localStorage", localStorageStub)
  vi.stubGlobal(
    "fetch",
    createCollectionArtworkFetch({
      posterPath: "/harry-potter-collection.jpg",
      collection: { providerId: 1241, title: "Harry Potter Collection" },
    })
  )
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
  localStorageValues.clear()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe("FinderBrowser collection poster", () => {
  it("renders the shared franchise collection poster in the poster column", async () => {
    const artworkFetch = createCollectionArtworkFetch({
      posterPath: "/harry-potter-collection.jpg",
      collection: { providerId: 1241, title: "Harry Potter Collection" },
    })
    vi.stubGlobal("fetch", artworkFetch)

    const view = renderFolder(franchiseItem, true)

    expect(
      await screen.findByAltText("Artwork for Harry Potter Collection")
    ).toHaveAttribute(
      "src",
      expect.stringContaining("harry-potter-collection.jpg")
    )
    expect(
      view.container.querySelector(".save-list-group-artwork-frame")
    ).toBeInTheDocument()
    expect(requestedArtwork(artworkFetch)).toContainEqual(
      expect.objectContaining({
        collectionMembers: [
          { title: "Harry Potter and the Philosopher's Stone", year: 2001 },
          { title: "Harry Potter and the Chamber of Secrets", year: 2002 },
          { title: "Harry Potter and the Prisoner of Azkaban", year: 2004 },
        ],
      })
    )
  })

  it("keeps the folder tree visible when no collection resolves", async () => {
    vi.useFakeTimers()
    const artworkFetch = createCollectionArtworkFetch({})
    vi.stubGlobal("fetch", artworkFetch)

    const view = renderFolder(otherFranchiseItem, true)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MEDIA_ARTWORK_FLUSH_DELAY_MS)
      const [fetchResult] = artworkFetch.mock.results
      expect(fetchResult?.type).toBe("return")
      if (fetchResult?.type !== "return") {
        throw new Error("Expected the collection artwork request to start")
      }
      await fetchResult.value
    })

    expect(screen.queryByText("No poster found")).not.toBeInTheDocument()
    expect(
      view.container.querySelector(".save-list-group-artwork-frame")
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Sample Saga" })
    ).toBeInTheDocument()
  })

  it("does not request a collection for a folder that holds a single title", async () => {
    vi.useFakeTimers()
    const artworkFetch = createCollectionArtworkFetch({})
    vi.stubGlobal("fetch", artworkFetch)

    const view = renderFolder(singleTitleItem, true)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MEDIA_ARTWORK_FLUSH_DELAY_MS)
      await Promise.all(
        artworkFetch.mock.results.flatMap((result) =>
          result.type === "return" ? [result.value] : []
        )
      )
    })

    expect(
      view.container.querySelector(".save-list-group-artwork-frame")
    ).not.toBeInTheDocument()
    expect(
      requestedArtwork(artworkFetch).some(
        (request) => request.collectionMembers !== undefined
      )
    ).toBe(false)
  })

  it("does not request a collection when row posters are off", async () => {
    vi.useFakeTimers()
    const artworkFetch = createCollectionArtworkFetch({})
    vi.stubGlobal("fetch", artworkFetch)

    const view = renderFolder(franchiseItem, false)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MEDIA_ARTWORK_FLUSH_DELAY_MS)
    })

    expect(
      view.container.querySelector(".save-list-group-artwork-frame")
    ).not.toBeInTheDocument()
    expect(artworkFetch).not.toHaveBeenCalled()
  })
})
