import { exports } from "cloudflare:workers"
import { afterEach, expect, it, vi } from "vitest"

afterEach(() => vi.restoreAllMocks())

const heat = {
  id: 949,
  title: "Heat",
  release_date: "1995-12-15",
  poster_path: "/heat.jpg",
}

it("answers a list of titles over RPC and asks TMDB once for a repeated one", async () => {
  const asked: Array<string> = []
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const { hostname, pathname } = new URL(new Request(input).url)
    asked.push(`${hostname}${pathname}`)
    if (pathname === "/3/search/movie") {
      return Response.json({ results: [heat] })
    }
    return pathname === "/3/movie/949"
      ? Response.json(heat)
      : new Response(null, { status: 404 })
  })
  const request = { mediaKind: "movie" as const, title: "Heat", year: 1995 }
  const results = await exports.default.findArtwork([request, request])
  expect(results).toMatchObject([
    { posterPath: "/heat.jpg" },
    { posterPath: "/heat.jpg" },
  ])
  await exports.default.findArtwork([request])
  expect(asked).toEqual([...new Set(asked)])
  expect(asked.length).toBeGreaterThan(0)
})
