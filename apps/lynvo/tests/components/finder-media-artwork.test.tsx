import { render, screen, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  FinderArtworkDisplay,
  useFinderEpisodeStill,
} from "~/components/save-list/finder-media-artwork"

import type {
  MediaArtworkRequest,
  MediaArtworkResult,
} from "../../shared/api-contracts"
import { readJsonInitBody } from "../support/request-inspection"

const EpisodeStillHarness = ({
  label,
  fallbackIcon,
  isWatched = false,
  isDimmed = false,
  isResolving = false,
}: {
  readonly label: string
  readonly fallbackIcon: ReactNode
  readonly isWatched?: boolean
  readonly isDimmed?: boolean
  readonly isResolving?: boolean
}) => {
  const { imagePath, imageType, isLookupPending, hasNoEpisodeStill } =
    useFinderEpisodeStill(label)

  return (
    <FinderArtworkDisplay
      label={label}
      fallbackIcon={fallbackIcon}
      isResolving={isResolving}
      isDimmed={isDimmed}
      isWatched={isWatched}
      imagePath={imagePath}
      imageType={imageType}
      isLookupPending={isLookupPending}
      hasNoEpisodeStill={hasNoEpisodeStill}
    />
  )
}

const EpisodeTitleHarness = ({ label }: { readonly label: string }) => (
  <span>{useFinderEpisodeStill(label).episodeDisplayTitle}</span>
)

describe("episode still presentation", () => {
  beforeEach(() => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ results: [{ stillPath: "/still.jpg" }] }), {
        headers: { "Content-Type": "application/json" },
      })
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("uses the wide-card source for landscape episode stills", async () => {
    const { container } = render(
      <EpisodeStillHarness
        label="Warden.S03E01.Episode.2160p.mkv"
        fallbackIcon={<span>Fallback</span>}
      />
    )

    await waitFor(() => {
      const fullImage = container.querySelector('img:not([aria-hidden="true"])')
      expect(fullImage).toHaveAttribute(
        "src",
        "https://image.tmdb.org/t/p/w780/still.jpg"
      )
    })
  })

  it("requests still-sized sources for retina screens", async () => {
    const { container } = render(
      <EpisodeStillHarness
        label="Warden.S03E01.Episode.2160p.mkv"
        fallbackIcon={<span>Fallback</span>}
      />
    )

    await waitFor(() => {
      const fullImage = container.querySelector('img:not([aria-hidden="true"])')
      expect(fullImage).toHaveAttribute(
        "srcSet",
        "https://image.tmdb.org/t/p/w300/still.jpg 300w, https://image.tmdb.org/t/p/w780/still.jpg 780w, https://image.tmdb.org/t/p/w1280/still.jpg 1280w"
      )
      expect(fullImage).toHaveAttribute(
        "sizes",
        "(min-width: 1024px) 24rem, (min-width: 768px) 16rem, calc(100vw - 1.5rem)"
      )
    })
  })

  it("shows a skeleton while the lookup is pending instead of the fallback icon", () => {
    const { container } = render(
      <EpisodeStillHarness
        label="Warden.S03E01.Episode.2160p.mkv"
        fallbackIcon={<span>Fallback</span>}
      />
    )

    expect(screen.queryByText("Fallback")).not.toBeInTheDocument()
    expect(screen.queryByText("No episode image")).not.toBeInTheDocument()
    expect(
      container.querySelector('[data-slot="skeleton"]')
    ).toBeInTheDocument()
  })

  it("shows the raw filename until TMDB returns the episode title", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [{ stillPath: "/still.jpg", episodeTitle: "The Arrival" }],
        }),
        { headers: { "Content-Type": "application/json" } }
      )
    )
    render(<EpisodeTitleHarness label="Harbor.Lights.S02E04.1080p.mkv" />)

    expect(
      screen.getByText("Harbor.Lights.S02E04.1080p.mkv")
    ).toBeInTheDocument()
    expect(await screen.findByText("4. The Arrival")).toBeInTheDocument()
  })

  it("renders watched episode stills in grayscale", async () => {
    const { container } = render(
      <EpisodeStillHarness
        label="Warden.S03E01.Episode.2160p.mkv"
        fallbackIcon={<span>Fallback</span>}
        isWatched
      />
    )

    await waitFor(() => {
      expect(container.querySelector("img")).toBeInTheDocument()
    })
    const stillFrame = container.querySelector(".aspect-video")
    expect(stillFrame).toHaveClass("grayscale")
    expect(screen.getByRole("img")).toHaveAccessibleName(
      "Warden.S03E01.Episode.2160p.mkv, Watched"
    )
  })

  it("announces expired episode stills when they are dimmed", () => {
    render(
      <EpisodeStillHarness
        label="Warden.S03E01.Episode.2160p.mkv"
        fallbackIcon={<span>Fallback</span>}
        isDimmed
      />
    )

    expect(screen.getByRole("img")).toHaveAccessibleName(
      "Warden.S03E01.Episode.2160p.mkv, Expired"
    )
  })

  it("keeps the resolving announcement outside the still image", () => {
    render(
      <EpisodeStillHarness
        label="Warden.S03E01.Episode.2160p.mkv"
        fallbackIcon={<span>Fallback</span>}
        isResolving
      />
    )

    expect(
      screen.getByRole("status", {
        name: "Loading Warden.S03E01.Episode.2160p.mkv…",
      })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("img").querySelector('[data-slot="spinner"]')
    ).not.toBeInTheDocument()
  })
})

const mockEpisodeArtworkResult = (result: MediaArtworkResult) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    return new Response(JSON.stringify({ results: [result] }), {
      headers: { "Content-Type": "application/json" },
    })
  })

describe("episode still states without a still", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("shows a text placeholder instead of the show poster when the episode is found without a still", async () => {
    // The server found the episode by its filename title and TMDB has no still
    // for it, so the episode title comes back without a still path.
    mockEpisodeArtworkResult({
      posterPath: "/season-poster.jpg",
      episodeTitle: "Wall",
      seasonNumber: 1,
      episodeNumber: 19,
      identity: { providerId: 207_468, title: "Harbor Lights", year: 2019 },
      candidates: [],
    })
    const { container } = render(
      <EpisodeStillHarness
        label="Harbor.Lights.S02E19.Wall.1080p.mkv"
        fallbackIcon={<span>Fallback</span>}
      />
    )

    expect(await screen.findByText("No episode image")).toBeInTheDocument()
    expect(container.querySelector("img")).not.toBeInTheDocument()
    expect(screen.queryByText("Fallback")).not.toBeInTheDocument()
  })

  it("keeps the fallback icon and no poster when the show resolves but the episode is not found", async () => {
    // TMDB resolves the show but has no such episode, so no episode title comes
    // back. That is not a missing still: the episode simply is not known.
    mockEpisodeArtworkResult({
      posterPath: "/season-poster.jpg",
      identity: { providerId: 318_001, title: "Lantern Coast", year: 2021 },
      candidates: [],
    })
    const { container } = render(
      <EpisodeStillHarness
        label="Lantern.Coast.S02E19.Wall.1080p.mkv"
        fallbackIcon={<span>Fallback</span>}
      />
    )

    expect(await screen.findByText("Fallback")).toBeInTheDocument()
    expect(container.querySelector("img")).not.toBeInTheDocument()
    expect(screen.queryByText("No episode image")).not.toBeInTheDocument()
  })

  it("shows the episode still and never the poster when TMDB has one", async () => {
    mockEpisodeArtworkResult({
      posterPath: "/season-poster.jpg",
      stillPath: "/still-20.jpg",
      episodeTitle: "Blue Hour",
    })
    const { container } = render(
      <EpisodeStillHarness
        label="Harbor.Lights.S02E20.1080p.mkv"
        fallbackIcon={<span>Fallback</span>}
      />
    )

    await waitFor(() => {
      expect(
        container.querySelector('img:not([aria-hidden="true"])')
      ).toHaveAttribute("src", "https://image.tmdb.org/t/p/w780/still-20.jpg")
    })
    expect(container.querySelector('img[src*="season-poster"]')).toBeNull()
    expect(screen.queryByText("No episode image")).not.toBeInTheDocument()
  })

  it("keeps the fallback icon and no poster when the episode has no season to look up", async () => {
    // Without a season the server never looks up the episode, so a resolved
    // show says nothing about its still.
    mockEpisodeArtworkResult({
      posterPath: "/show-poster.jpg",
      identity: { providerId: 7, title: "Harbor Lights" },
    })
    const { container } = render(
      <EpisodeStillHarness
        label="Harbor.Lights.EP21.1080p.mkv"
        fallbackIcon={<span>Fallback</span>}
      />
    )

    expect(await screen.findByText("Fallback")).toBeInTheDocument()
    expect(container.querySelector("img")).not.toBeInTheDocument()
    expect(screen.queryByText("No episode image")).not.toBeInTheDocument()
  })

  it("keeps the fallback icon for candidates-only results", async () => {
    mockEpisodeArtworkResult({
      candidates: [{ providerId: 42, title: "Harbor Lights", mediaKind: "tv" }],
    })
    render(
      <EpisodeStillHarness
        label="Harbor.Lights.S02E22.1080p.mkv"
        fallbackIcon={<span>Fallback</span>}
      />
    )

    expect(await screen.findByText("Fallback")).toBeInTheDocument()
    expect(screen.queryByText("No episode image")).not.toBeInTheDocument()
  })
})

const EpisodeLookupHarness = ({
  label,
  parentFolderName,
  showYear,
}: {
  readonly label: string
  readonly parentFolderName?: string
  readonly showYear?: number
}) => {
  useFinderEpisodeStill(label, parentFolderName, { showYear })
  return null
}

const getLookedUpRequests = (): Array<unknown> => {
  const [, init] = vi.mocked(globalThis.fetch).mock.calls[0] ?? []
  const body = readJsonInitBody(init)
  if (!("requests" in body) || !Array.isArray(body.requests)) {
    throw new Error("Missing artwork requests")
  }
  const requests: Array<unknown> = body.requests
  return requests
}

describe("episode still lookup identity", () => {
  beforeEach(() => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ results: [] }), {
        headers: { "Content-Type": "application/json" },
      })
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("looks up an episode under the show year from its season listing", async () => {
    render(
      <EpisodeLookupHarness
        label="Overlord.S02E03.1080p.WEB.mkv"
        parentFolderName="Overlord S02"
        showYear={2015}
      />
    )

    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledOnce())
    expect(getLookedUpRequests()).toEqual([
      expect.objectContaining({
        mediaKind: "tv",
        title: "Overlord",
        year: 2015,
        seasonNumber: 2,
        episodeNumber: 3,
      }),
    ])
  })

  it("keeps the lookup unscoped when no show year is known", async () => {
    render(
      <EpisodeLookupHarness
        label="Overlord.S02E04.1080p.WEB.mkv"
        parentFolderName="Overlord S02"
      />
    )

    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledOnce())
    expect(getLookedUpRequests()).toEqual([
      expect.not.objectContaining({ year: expect.anything() }),
    ])
  })
})

describe("episode still lookup failures", () => {
  const failedLabel = "Failure.Sample.S05E01.1080p.WEB.mkv"

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("falls back to the row icon instead of a pending skeleton when the lookup fails", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"))

    const { container } = render(
      <EpisodeStillHarness
        label={failedLabel}
        fallbackIcon={<span>Fallback</span>}
      />
    )

    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledOnce())
    await screen.findByText("Fallback")
    expect(container.querySelector(".loading-skeleton-pulse")).toBeNull()
  })

  it("asks again when the row mounts after a failed lookup", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ results: [{ stillPath: "/recovered.jpg" }] }),
          { headers: { "Content-Type": "application/json" } }
        )
      )

    const firstRender = render(
      <EpisodeStillHarness
        label={failedLabel}
        fallbackIcon={<span>Fallback</span>}
      />
    )
    await screen.findByText("Fallback")
    firstRender.unmount()

    const { container } = render(
      <EpisodeStillHarness
        label={failedLabel}
        fallbackIcon={<span>Fallback</span>}
      />
    )

    await waitFor(() => {
      const fullImage = container.querySelector('img:not([aria-hidden="true"])')
      expect(fullImage).toHaveAttribute(
        "src",
        "https://image.tmdb.org/t/p/w780/recovered.jpg"
      )
    })
    expect(globalThis.fetch).toHaveBeenCalledTimes(2)
  })
})

describe("episode still lookups across batches", () => {
  it("shows every still once results arrive in a later batch", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      // SAFETY: the test fetch receives the JSON body produced by the artwork client
      const requestBody = readJsonInitBody(init) as {
        readonly requests: ReadonlyArray<MediaArtworkRequest>
      }
      return new Response(
        JSON.stringify({
          results: requestBody.requests.map(() => ({
            stillPath: "/batched.jpg",
          })),
        }),
        { headers: { "Content-Type": "application/json" } }
      )
    })
    const labels = Array.from(
      { length: 13 },
      (_unusedValue, episodeIndex) =>
        `Batched.Sample.S01E${String(episodeIndex + 1).padStart(2, "0")}.1080p.mkv`
    )

    const { container } = render(
      <>
        {labels.map((label) => (
          <EpisodeStillHarness
            key={label}
            label={label}
            fallbackIcon={<span>Fallback</span>}
          />
        ))}
      </>
    )

    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2))
    await waitFor(() => {
      const fullImages = container.querySelectorAll(
        'img:not([aria-hidden="true"])'
      )
      expect(fullImages).toHaveLength(labels.length)
    })
    expect(screen.queryByText("Fallback")).not.toBeInTheDocument()
  })
})
