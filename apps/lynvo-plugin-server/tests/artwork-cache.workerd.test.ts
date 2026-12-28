import { afterEach, expect, it, vi } from "vitest"

import { fetchArtwork } from "../src/artwork-cache"

afterEach(() => vi.restoreAllMocks())

it("trims TMDB episode payloads before caching", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      id: 1,
      episodes: [{ name: "Episode", crew: ["large"], episode_number: 1 }],
      created_by: ["large"],
    })
  )
  const result = await fetchArtwork(
    new URL("https://internal/tmdb/tv/1/season/2"),
    "test-token"
  )
  expect(await result.json()).toEqual({
    id: 1,
    episodes: [{ name: "Episode", episode_number: 1 }],
  })
  expect(fetchSpy.mock.calls[0]?.[0]).toEqual(
    new URL("https://api.themoviedb.org/3/tv/1/season/2")
  )
})

it("never sends the TMDB token to TVMaze or follows arbitrary redirects", async () => {
  const fetchSpy = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(Response.redirect("https://other.example/shows/2", 301))
  const response = await fetchArtwork(
    new URL("https://internal/tvmaze/lookup/shows?thetvdb=1"),
    "test-token"
  )
  expect(fetchSpy).toHaveBeenCalledOnce()
  expect(
    new Headers(fetchSpy.mock.calls[0]?.[1]?.headers).has("authorization")
  ).toBe(false)
  expect(response.status).toBe(502)
  expect(response.headers.get("cache-control")).toBe("no-store")
})

it("propagates Retry-After on upstream throttling", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(null, { status: 429, headers: { "Retry-After": "17" } })
  )
  const response = await fetchArtwork(
    new URL("https://internal/tmdb/tv/1"),
    "test-token"
  )
  expect(response.status).toBe(429)
  expect(response.headers.get("retry-after")).toBe("17")
})
