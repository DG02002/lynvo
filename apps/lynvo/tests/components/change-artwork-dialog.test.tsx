import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ChangeArtworkDialog } from "~/components/links/change-artwork-dialog"
import type { LinkViewItem } from "~/features/links/types"

import { readJsonInitBody } from "../support/request-inspection"

const item: LinkViewItem = {
  url: "https://media.example/movie",
  timestamp: Date.now(),
  title: "Sample Movie",
  metadata: {
    schemaVersion: 3,
    source: {},
    extraction: { extractedLinks: [] },
    playback: { openedUrls: [] },
  },
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("ChangeArtworkDialog", () => {
  it("announces result counts without making the candidate grid a live region", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            {
              candidates: [
                {
                  providerId: 1,
                  title: "Sample Movie",
                  year: 2024,
                  mediaKind: "movie",
                  posterPath: "/poster.jpg",
                },
              ],
            },
          ],
        }),
        { headers: { "Content-Type": "application/json" } }
      )
    )

    render(
      <ChangeArtworkDialog
        item={item}
        open
        onOpenChange={vi.fn()}
        setArtwork={vi.fn()}
      />
    )

    const status = await screen.findByRole("status")
    await waitFor(() =>
      expect(status).toHaveTextContent("Found 1 artwork result.")
    )
    const candidate = await screen.findByRole("button", {
      name: "Sample Movie (2024)",
    })

    expect(status).not.toContainElement(candidate)
  })

  it("opens prefilled with the item's title and searches immediately", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            {
              candidates: [
                {
                  providerId: 1,
                  title: "Sample Movie",
                  year: 2024,
                  mediaKind: "movie",
                  posterPath: "/poster.jpg",
                },
              ],
            },
          ],
        }),
        { headers: { "Content-Type": "application/json" } }
      )
    )

    render(
      <ChangeArtworkDialog
        item={item}
        open
        onOpenChange={vi.fn()}
        setArtwork={vi.fn()}
      />
    )

    expect(screen.getByRole("textbox", { name: "Search title" })).toHaveValue(
      "Sample Movie"
    )
    const status = await screen.findByRole("status")
    expect(status).toHaveTextContent("Found 1 artwork result.")
    expect(fetchMock).toHaveBeenCalled()
  })

  it("prefills a scene-style saved title with its parsed name", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            {
              candidates: [
                {
                  providerId: 1,
                  title: "The Avengers",
                  year: 2012,
                  mediaKind: "movie",
                  posterPath: "/poster.jpg",
                },
              ],
            },
          ],
        }),
        { headers: { "Content-Type": "application/json" } }
      )
    )

    render(
      <ChangeArtworkDialog
        item={{ ...item, title: "The.Avengers.1080p.mkv" }}
        open
        onOpenChange={vi.fn()}
        setArtwork={vi.fn()}
      />
    )

    expect(screen.getByRole("textbox", { name: "Search title" })).toHaveValue(
      "The Avengers"
    )
    const status = await screen.findByRole("status")
    expect(status).toHaveTextContent("Found 1 artwork result.")
  })

  it("shows a follow-up search error instead of retaining stale candidates", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              {
                candidates: [
                  {
                    providerId: 905,
                    title: "First Candidate Film",
                    year: 2024,
                    mediaKind: "movie",
                    posterPath: "/first-candidate.jpg",
                  },
                ],
              },
            ],
          }),
          { headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(new Response("unavailable", { status: 503 }))

    render(
      <ChangeArtworkDialog
        item={{ ...item, title: "First Candidate Film" }}
        open
        onOpenChange={vi.fn()}
        setArtwork={vi.fn()}
      />
    )

    expect(
      await screen.findByRole("button", { name: "First Candidate Film (2024)" })
    ).toBeVisible()
    fireEvent.change(screen.getByRole("textbox", { name: "Search title" }), {
      target: { value: "Follow up query" },
    })

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Search failed")
    )
    expect(
      screen.queryByRole("button", { name: "First Candidate Film (2024)" })
    ).not.toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("keeps a typed query when a realtime update replaces the item object", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ results: [] }), {
        headers: { "Content-Type": "application/json" },
      })
    )
    const { rerender } = render(
      <ChangeArtworkDialog
        item={{ ...item, title: "Sample Movie" }}
        open
        onOpenChange={vi.fn()}
        setArtwork={vi.fn()}
      />
    )
    const searchInput = screen.getByRole("textbox", { name: "Search title" })
    fireEvent.change(searchInput, { target: { value: "My edited query" } })

    rerender(
      <ChangeArtworkDialog
        item={{ ...item, title: "Sample Movie" }}
        open
        onOpenChange={vi.fn()}
        setArtwork={vi.fn()}
      />
    )

    expect(searchInput).toHaveValue("My edited query")
  })

  it("searches as the user types, including the other spelling of a title word", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_input, init) => {
        // SAFETY: requests are serialized by the real artwork client.
        const { requests } = readJsonInitBody(init) as {
          requests: Array<{ title: string; mediaKind: string }>
        }
        return new Response(
          JSON.stringify({
            results: requests.map(({ title, mediaKind }) => ({
              candidates:
                mediaKind === "movie"
                  ? [
                      {
                        providerId: title === "doctor dolittle" ? 3 : 2,
                        title:
                          title === "doctor dolittle"
                            ? "Doctor Dolittle"
                            : "Dr. Dolittle 2",
                        year: title === "doctor dolittle" ? 1998 : 2001,
                        mediaKind: "movie",
                      },
                    ]
                  : [],
            })),
          }),
          { headers: { "Content-Type": "application/json" } }
        )
      })

    render(
      <ChangeArtworkDialog
        item={{ ...item, title: "" }}
        open
        onOpenChange={vi.fn()}
        setArtwork={vi.fn()}
      />
    )
    fireEvent.change(screen.getByRole("textbox", { name: "Search title" }), {
      target: { value: "dr dolittle" },
    })

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Found 2 artwork results."
      )
    )
    const candidateNames = screen
      .getAllByRole("button", { name: /Dolittle/ })
      .map((candidate) => candidate.getAttribute("aria-label"))
    expect(candidateNames).toEqual([
      "Doctor Dolittle (1998)",
      "Dr. Dolittle 2 (2001)",
    ])
    // SAFETY: requests are serialized by the real artwork client.
    const lastBody = readJsonInitBody(fetchMock.mock.lastCall?.[1]) as {
      requests: Array<{ title: string }>
    }
    expect(new Set(lastBody.requests.map(({ title }) => title))).toEqual(
      new Set(["dr dolittle", "doctor dolittle"])
    )
  })

  it("prefills the title the Library card shows when the saved title is a file id", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ results: [] }), {
        headers: { "Content-Type": "application/json" },
      })
    )

    render(
      <ChangeArtworkDialog
        item={{
          ...item,
          title: "5473",
          metadata: {
            ...item.metadata,
            extraction: {
              extractedLinks: [
                {
                  nodeKey: "playable",
                  url: "https://media.example/5473",
                  label: "Dr Dolittle (1998) 2160p BluRay x265.mkv",
                  type: "file",
                  mediaNodeKind: "playable",
                },
              ],
            },
          },
        }}
        open
        onOpenChange={vi.fn()}
        setArtwork={vi.fn()}
      />
    )

    expect(screen.getByRole("textbox", { name: "Search title" })).toHaveValue(
      "Dr Dolittle"
    )
  })
})
