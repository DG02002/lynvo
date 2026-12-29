import { act } from "react"
import { createRoot } from "react-dom/client"
import { expect, it, onTestFinished, vi } from "vitest"
import type { SavedArtwork } from "~shared/api-contracts"

import { useMediaArtworkLookup } from "~/features/links/media-artwork"
import { getMediaArtworkKey } from "~/features/links/media-artwork/media-artwork-client"
import { MEDIA_ARTWORK_CACHE_STORAGE_KEY } from "~/lib/constants"

const REQUEST = { mediaKind: "tv", title: "Night Harbor" } as const
const SAVED: SavedArtwork = {
  artworkSource: "tmdb",
  title: "Night Harbor",
  providerId: 7,
  posterPath: "/harbor.jpg",
  genres: ["Anime", "Action"],
}

const Genres = () => {
  const { artwork } = useMediaArtworkLookup(REQUEST, SAVED)
  return <p>{artwork?.genres?.join(" · ")}</p>
}

it("shows the saved artwork details over an older copy in the browser", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  localStorage.setItem(
    MEDIA_ARTWORK_CACHE_STORAGE_KEY,
    JSON.stringify([
      {
        key: getMediaArtworkKey(REQUEST),
        value: { posterPath: "/old.jpg", genres: ["Animation"] },
        expiresAt: Date.now() + 60_000,
      },
    ])
  )
  const host = document.createElement("div")
  const root = createRoot(host)
  onTestFinished(async () => {
    await act(async () => root.unmount())
    localStorage.clear()
    vi.unstubAllGlobals()
  })
  await act(async () => root.render(<Genres />))
  expect(host.textContent).toBe("Anime · Action")
})
