import { render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { GallerySaveGrid } from "~/components/save-list/gallery-save-grid"
import type { GalleryGroup } from "~/features/links/media-artwork"
import type { LinkListItem } from "~/features/links/types"

import { createLinkItemActions } from "../support/link-item-actions"
import { SaveListSessionTestProvider } from "../support/save-list-session-provider"

const folderItem: LinkListItem = {
  kind: "saved",
  id: "sample-saga-folder",
  url: "https://example.com/sample-saga-folder",
  timestamp: 1,
  title: "Sample Saga Octalogy",
  metadata: {
    schemaVersion: 3,
    source: {},
    extraction: { extractedLinks: [] },
    playback: { openedUrls: [] },
  },
}

const franchiseGroup = (title: string): GalleryGroup => ({
  key: `item:${title}`,
  displayTitle: title,
  artworkRequest: {
    title,
    collectionMembers: [
      { title: "Sample Film One", year: 2001 },
      { title: "Sample Film Two", year: 2002 },
    ],
    collectionQueries: ["sample saga"],
  },
  lastAddedAt: Date.now(),
  items: [folderItem],
})

const renderGroup = (group: GalleryGroup) =>
  render(
    <SaveListSessionTestProvider
      actions={createLinkItemActions()}
      extractingItems={new Set()}
      isHydrating={false}
      highlightedId={null}
    >
      <GallerySaveGrid
        groups={[group]}
        currentTimeMs={Date.now()}
        onOpenItem={vi.fn()}
        onOpenGroup={vi.fn()}
      />
    </SaveListSessionTestProvider>
  )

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
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("Gallery folder card collection artwork", () => {
  it("titles a franchise folder card with its collection name and poster", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(
        Response.json({
          results: [
            {
              posterPath: "/sample-saga.jpg",
              collection: { providerId: 7001, title: "Sample Saga Collection" },
            },
          ],
        })
      )
    )

    renderGroup(franchiseGroup("Sample Saga Octalogy"))

    expect(
      await screen.findByRole("heading", { name: "Sample Saga Collection" })
    ).toBeInTheDocument()
    expect(
      screen.getByAltText("Artwork for Sample Saga Collection")
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "View Sample Saga Collection" })
    ).toBeInTheDocument()
  })

  it("keeps the saved title when no collection is verified", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(Response.json({ results: [{}] }))
    )

    renderGroup(franchiseGroup("Sample Saga Trilogy"))

    expect(await screen.findByText("No poster found")).toBeInTheDocument()
    expect(
      screen.getByRole("heading", { name: "Sample Saga Trilogy" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "View Sample Saga Octalogy" })
    ).toBeInTheDocument()
  })
})
