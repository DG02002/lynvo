import { act } from "@testing-library/react"
import { hydrateRoot } from "react-dom/client"
import { renderToString } from "react-dom/server"
import { createMemoryRouter, RouterProvider } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { FinderBrowser } from "~/components/save-list/finder-browser"
import { getMediaArtworkKey } from "~/features/links/media-artwork/media-artwork-client"
import type { LinkViewItem } from "~/features/links/types"
import { MEDIA_ARTWORK_CACHE_STORAGE_PREFIX } from "~/lib/constants"

import type { MediaArtworkRequest } from "../../shared/api-contracts"
import { createMemoryStorage } from "../memory-storage"
import { createLinkItemActions } from "../support/link-item-actions"
import { SaveListSessionTestProvider } from "../support/save-list-session-provider"

const SAVED_LINK_ID = "overlord-saved-link"
const FOLDER_PATH_SEARCH =
  "path=1%3Agroup%3Afolder-s02/1.0%3Agroup%3Afolder-s02-avc-amzn-1080p-web-dl-h264"

const episodeLink = (label: string, nodeKey: string) => ({
  nodeKey,
  url: `https://media.example/overlord/${nodeKey}`,
  label,
  id: nodeKey,
  type: "file" as const,
  size: "1.05 GB",
  mediaNodeKind: "playable" as const,
})

const overlordItem: LinkViewItem = {
  id: SAVED_LINK_ID,
  url: "https://media.example/overlord",
  timestamp: 1_700_000_000_000,
  title: "Overlord (2015)",
  metadata: {
    schemaVersion: 3,
    source: { sourceName: "Streambox" },
    extraction: {
      extractedLinks: [
        {
          nodeKey: "1:group:folder-s02",
          nodeUrl: "https://media.example/overlord/folder-s02/",
          label: "folder-s02",
          id: "1:group:folder-s02",
          type: "folder",
          mediaNodeKind: "group",
          childrenResolved: true,
          children: [
            {
              nodeKey: "1.0:group:folder-s02-avc-amzn-1080p-web-dl-h264",
              nodeUrl:
                "https://media.example/overlord/folder-s02-avc-amzn-1080p-web-dl-h264/",
              label: "folder-s02-avc-amzn-1080p-web-dl-h264",
              id: "1.0:group:folder-s02-avc-amzn-1080p-web-dl-h264",
              type: "folder",
              mediaNodeKind: "group",
              childrenResolved: true,
              children: [
                episodeLink("Overlord.2015.S02E01.1080p.AMZN.WEB-DL.mkv", "e1"),
                episodeLink("Overlord.2015.S02E02.1080p.AMZN.WEB-DL.mkv", "e2"),
              ],
            },
          ],
        },
      ],
    },
    playback: { openedUrls: [] },
  },
}

const seasonArtworkRequest: MediaArtworkRequest = {
  mediaKind: "tv",
  title: "Overlord",
  year: 2015,
  seasonNumber: 2,
}

const storage = createMemoryStorage()

const FinderBrowserRoute = () => (
  <SaveListSessionTestProvider
    actions={createLinkItemActions()}
    extractingItems={new Set()}
    shouldShowRowPosters
  >
    <FinderBrowser
      item={{ ...overlordItem, kind: "saved" }}
      onExit={() => undefined}
    />
  </SaveListSessionTestProvider>
)

const createFinderRouter = (search: string) =>
  createMemoryRouter(
    [{ path: "/save/folder/:savedLinkId", element: <FinderBrowserRoute /> }],
    {
      initialEntries: [`/save/folder/${SAVED_LINK_ID}?${search}`],
    }
  )

// React Router re-serializes the request query with URLSearchParams before it
// server-renders, so the browser's raw "/" separator reaches SSR as "%2F".
const SERVER_RENDERED_FOLDER_PATH_SEARCH = new URLSearchParams(
  FOLDER_PATH_SEARCH
).toString()

const readHeaderTitle = (root: ParentNode): string | null =>
  root.querySelector("h1")?.getAttribute("aria-label") ?? null

describe("finder folder header hydration", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", storage)
    vi.stubGlobal("fetch", vi.fn())
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    Object.defineProperty(HTMLElement.prototype, "scrollTo", {
      configurable: true,
      value: () => undefined,
    })
    // A reload restores artwork cached by the previous visit before hydration.
    storage.setItem(
      `${MEDIA_ARTWORK_CACHE_STORAGE_PREFIX}${getMediaArtworkKey(seasonArtworkRequest)}`,
      JSON.stringify({
        value: { posterPath: "/overlord-season-2.jpg" },
        titleMatchVersion: undefined,
        expiresAt: Date.now() + 60_000,
      })
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    storage.clear()
    Reflect.deleteProperty(HTMLElement.prototype, "scrollTo")
  })

  it("renders the same header title on the server and on the first client render", async () => {
    const serverHtml = renderToString(
      <RouterProvider
        router={createFinderRouter(SERVER_RENDERED_FOLDER_PATH_SEARCH)}
      />
    )
    const serverContainer = document.createElement("div")
    serverContainer.innerHTML = serverHtml
    const serverTitle = readHeaderTitle(serverContainer)

    const container = document.createElement("div")
    container.innerHTML = serverHtml
    document.body.append(container)
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {})
    const recoverableErrors: unknown[] = []

    await act(async () => {
      hydrateRoot(
        container,
        <RouterProvider router={createFinderRouter(FOLDER_PATH_SEARCH)} />,
        {
          onRecoverableError: (error) => {
            recoverableErrors.push(error)
          },
        }
      )
    })

    const clientTitle = readHeaderTitle(container)
    const hydrationWarnings = consoleError.mock.calls.filter((call) =>
      String(call[0]).includes("did not match")
    )
    consoleError.mockRestore()
    container.remove()

    expect(recoverableErrors).toEqual([])
    expect(hydrationWarnings).toEqual([])
    expect(serverTitle).toBe(clientTitle)
  })
})
