import { describe, expect, it, vi } from "vitest"

import { createTmdbAdapter } from "../../workers/media-metadata/tmdb-adapter"

const createFetch = (response: Response) =>
  vi.fn(async (_input: RequestInfo | URL) => response)

describe("TMDB adapter", () => {
  it("does not make requests when the provider credential is absent", async () => {
    const fetch = vi.fn()
    const adapter = createTmdbAdapter({ fetch })

    const result = await adapter.searchMovie("Example Movie", 2026)

    expect(result).toEqual({
      kind: "disabled",
      message: "TMDB metadata is disabled",
    })
    expect(fetch).not.toHaveBeenCalled()
  })

  it("sends authenticated search requests and validates the response", async () => {
    const fetch = createFetch(
      new Response(
        JSON.stringify({
          results: [
            {
              id: 42,
              title: "Example Movie",
              release_date: "2026-04-03",
              poster_path: "/poster.jpg",
              overview: "A short description.",
            },
            { id: -1, title: "Invalid" },
          ],
        }),
        { status: 200 }
      )
    )
    const adapter = createTmdbAdapter({
      fetch,
      token: "secret-token",
      now: () => 1_750_000_000_000,
    })

    const [result, duplicate] = await Promise.all([
      adapter.searchMovie("Example Movie", 2026),
      adapter.searchMovie("Example Movie", 2026),
    ])

    expect(result.kind).toBe("success")
    expect(duplicate).toEqual(result)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(result.kind === "success" && result.value).toEqual([
      {
        providerId: 42,
        title: "Example Movie",
        year: 2026,
        posterPath: "/poster.jpg",
        overview: "A short description.",
      },
    ])
    const [request] = fetch.mock.calls[0] ?? []
    if (!request || typeof request === "string" || !("url" in request)) {
      throw new Error("TMDB transport did not receive a Request")
    }
    expect(request.url).toContain("/search/movie?")
    expect(request.url).toContain("query=Example+Movie")
    expect(request.url).toContain("year=2026")
    expect(request.headers.get("Authorization")).toBe("Bearer secret-token")
  })

  it("honors Retry-After for rate limits", async () => {
    const fetch = createFetch(
      new Response(JSON.stringify({ status_message: "Slow down" }), {
        status: 429,
        headers: { "Retry-After": "12" },
      })
    )
    const adapter = createTmdbAdapter({
      fetch,
      token: "secret-token",
      now: () => 1_750_000_000_000,
    })

    const result = await adapter.getMovieDetails(42)

    expect(result).toMatchObject({
      kind: "failure",
      failureKind: "rate-limited",
      retryAt: 1_750_000_012_000,
    })
  })

  it.each([{}, { titles: null }, { titles: [{ title: null }, {}] }])(
    "accepts absent and null alternative title fields %#",
    async (payload) => {
      const adapter = createTmdbAdapter({
        fetch: createFetch(Response.json(payload)),
        token: "secret-token",
      })

      await expect(adapter.getMovieAlternativeTitles(42)).resolves.toEqual({
        kind: "success",
        value: [],
      })
    }
  )

  it("supports HTTP-date and clamped Retry-After values", async () => {
    const now = Date.parse("2025-06-15T12:00:00Z")
    const fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ status_message: "Slow down" }), {
        status: 429,
        headers: {
          "Retry-After": new Date(now + 12_000).toUTCString(),
        },
      })
    )
    const adapter = createTmdbAdapter({
      fetch,
      token: "secret-token",
      now: () => now,
    })

    await expect(adapter.getMovieDetails(42)).resolves.toMatchObject({
      retryAt: now + 12_000,
    })
    const clampedAdapter = createTmdbAdapter({
      fetch: vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ status_message: "Slow down" }), {
          status: 429,
          headers: { "Retry-After": "-1" },
        })
      ),
      token: "secret-token",
      now: () => now,
    })
    await expect(clampedAdapter.getMovieDetails(42)).resolves.toMatchObject({
      retryAt: now,
    })
  })

  it("retries transient connection failures before returning", async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error("Network connection lost."))
      .mockRejectedValueOnce(new Error("Network connection lost."))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              {
                id: 42,
                title: "Sample Feature",
                release_date: "2026-01-02",
                poster_path: "/poster.jpg",
              },
            ],
          }),
          { status: 200 }
        )
      )
    const sleep = vi.fn(async () => undefined)
    const adapter = createTmdbAdapter({
      fetch,
      sleep,
      token: "secret-token",
    })

    const result = await adapter.searchMovie("Sample Feature", 2016)

    expect(result.kind).toBe("success")
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(sleep).toHaveBeenCalledTimes(2)
  })

  it("rejects responses that exceed the outbound byte limit", async () => {
    const fetch = createFetch(
      new Response("{}", {
        status: 200,
        headers: { "Content-Length": String(5 * 1024 * 1024 + 1) },
      })
    )
    const adapter = createTmdbAdapter({ fetch, token: "secret-token" })

    const result = await adapter.getMovieDetails(42)

    expect(result).toMatchObject({
      kind: "failure",
      failureKind: "permanent",
      message: "Outbound response exceeded the byte limit",
    })
  })

  it("classifies provider failures and malformed payloads without throwing", async () => {
    const serverFetch = createFetch(new Response("", { status: 503 }))
    const serverAdapter = createTmdbAdapter({
      fetch: serverFetch,
      token: "secret-token",
    })
    const serverResult = await serverAdapter.getTvDetails(42)
    expect(serverResult).toMatchObject({
      kind: "failure",
      failureKind: "retryable",
    })

    const malformedFetch = createFetch(
      new Response(JSON.stringify({ results: "not-an-array" }), { status: 200 })
    )
    const malformedAdapter = createTmdbAdapter({
      fetch: malformedFetch,
      token: "secret-token",
    })
    const malformedResult = await malformedAdapter.searchTv("Example")
    expect(malformedResult).toMatchObject({
      kind: "failure",
      failureKind: "permanent",
    })
  })

  it("normalizes movie details with TMDB attribution", async () => {
    const fetch = createFetch(
      new Response(
        JSON.stringify({
          id: 42,
          title: "Example Movie",
          release_date: "2026-04-03",
          poster_path: "/poster.jpg",
          backdrop_path: "/backdrop.jpg",
          overview: "A short description.",
        }),
        { status: 200 }
      )
    )
    const adapter = createTmdbAdapter({ fetch, token: "secret-token" })

    const result = await adapter.getMovieDetails(42)

    expect(result).toEqual({
      kind: "success",
      value: {
        kind: "movie",
        providerId: 42,
        title: "Example Movie",
        year: 2026,
        posterPath: "/poster.jpg",
        backdropPath: "/backdrop.jpg",
        overview: "A short description.",
        attribution: "TMDB",
      },
    })
    const [request] = fetch.mock.calls[0] ?? []
    if (!request || typeof request === "string" || !("url" in request)) {
      throw new Error("TMDB transport did not receive a Request")
    }
    expect(request.url).toContain("/movie/42")
  })

  it("accepts nullable TMDB detail strings", async () => {
    const fetch = createFetch(
      Response.json({
        id: 45,
        title: "Example Movie",
        name: null,
        overview: null,
        release_date: null,
        first_air_date: null,
        poster_path: null,
        backdrop_path: null,
      })
    )
    const adapter = createTmdbAdapter({ fetch, token: "secret-token" })

    await expect(adapter.getMovieDetails(45)).resolves.toEqual({
      kind: "success",
      value: {
        kind: "movie",
        providerId: 45,
        title: "Example Movie",
        attribution: "TMDB",
      },
    })
  })

  it("normalizes the genre list and picks the origin-country content rating", async () => {
    const fetch = createFetch(
      new Response(
        JSON.stringify({
          id: 43,
          name: "Example Show",
          first_air_date: "2019-11-14",
          poster_path: "/show-poster.jpg",
          origin_country: ["IN"],
          genres: [
            { id: 18, name: "Drama" },
            { id: 80, name: null },
          ],
          content_ratings: {
            results: [
              { iso_3166_1: "US", rating: "TV-MA" },
              { iso_3166_1: "IN", rating: "A" },
            ],
          },
        }),
        { status: 200 }
      )
    )
    const adapter = createTmdbAdapter({ fetch, token: "secret-token" })

    const result = await adapter.getTvDetails(43)

    expect(result).toEqual({
      kind: "success",
      value: {
        kind: "tv",
        providerId: 43,
        title: "Example Show",
        year: 2019,
        posterPath: "/show-poster.jpg",
        genres: ["Drama"],
        contentRating: "A",
        attribution: "TMDB",
      },
    })
    const [request] = fetch.mock.calls[0] ?? []
    if (!request || typeof request === "string" || !("url" in request)) {
      throw new Error("TMDB transport did not receive a Request")
    }
    expect(request.url).toContain("/tv/43?append_to_response=content_ratings")
  })

  it("falls back to the US movie certification without an origin rating", async () => {
    const fetch = createFetch(
      new Response(
        JSON.stringify({
          id: 44,
          title: "Example Movie",
          release_date: "2026-04-03",
          production_countries: [{ iso_3166_1: "FR" }],
          release_dates: {
            results: [
              {
                iso_3166_1: "FR",
                release_dates: [{ certification: "" }],
              },
              {
                iso_3166_1: "US",
                release_dates: [{ certification: "R" }],
              },
            ],
          },
        }),
        { status: 200 }
      )
    )
    const adapter = createTmdbAdapter({ fetch, token: "secret-token" })

    const result = await adapter.getMovieDetails(44)

    expect(result).toEqual({
      kind: "success",
      value: {
        kind: "movie",
        providerId: 44,
        title: "Example Movie",
        year: 2026,
        contentRating: "R",
        attribution: "TMDB",
      },
    })
  })

  it("resolves release-part episode numbering through TMDB episode groups", async () => {
    const responses = [
      new Response(
        JSON.stringify({ status_message: "The resource was not found." }),
        { status: 404 }
      ),
      new Response(
        JSON.stringify({
          results: [{ id: "parts-group", name: "Parts" }],
        }),
        { status: 200 }
      ),
      new Response(
        JSON.stringify({
          groups: [
            {
              name: "Part 4",
              order: 4,
              episodes: [
                {
                  id: 29,
                  name: "Chapter Twenty-Nine: The Sample Title",
                  order: 0,
                  season_number: 2,
                  episode_number: 9,
                  still_path: "/episode.jpg",
                },
              ],
            },
          ],
        }),
        { status: 200 }
      ),
    ]
    let responseIndex = 0
    const fetch = vi.fn(() => {
      const response = responses[responseIndex]
      responseIndex += 1
      if (!response) {
        throw new Error("Missing TMDB fixture response")
      }
      return Promise.resolve(response)
    })
    const adapter = createTmdbAdapter({ fetch, token: "secret-token" })

    const result = await adapter.getTvEpisodeDetails({
      providerId: 79_001,
      seasonNumber: 4,
      episodeNumber: 1,
    })

    expect(result).toEqual({
      kind: "success",
      value: {
        kind: "episode",
        providerId: 29,
        title: "Chapter Twenty-Nine: The Sample Title",
        stillPath: "/episode.jpg",
        seasonNumber: 4,
        episodeNumber: 1,
        attribution: "TMDB",
      },
    })
  })

  it("reads the type 1 TVDB order group into release-to-canonical entries", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          results: [
            { id: "air-date", name: "Original Air Date", type: 1 },
            { id: "tvdb-order", name: "TVDB Order", type: 1 },
          ],
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          groups: [
            {
              name: "Specials",
              order: 1,
              episodes: [
                {
                  id: 999,
                  name: "Sample Special",
                  order: 0,
                  season_number: 0,
                  episode_number: 1,
                },
              ],
            },
            {
              name: "Substitute Shinigami",
              order: 2,
              episodes: [
                {
                  id: 1000,
                  name: "Substitute Shinigami",
                  order: 0,
                  season_number: 1,
                  episode_number: 1,
                },
              ],
            },
            {
              name: "The Entry",
              order: 3,
              episodes: [
                {
                  id: 1001,
                  name: "The Entry",
                  order: 0,
                  season_number: 1,
                  episode_number: 21,
                },
                { id: 1002, name: "Unnumbered", order: 1, season_number: 1 },
              ],
            },
          ],
        })
      )
    const adapter = createTmdbAdapter({ fetch, token: "secret-token" })

    const result = await adapter.getTvdbEpisodeOrder(30_984)

    expect(result).toEqual({
      kind: "success",
      value: [
        {
          order: 1,
          name: "Specials",
          episodes: [{ order: 0, seasonNumber: 0, episodeNumber: 1 }],
        },
        {
          order: 2,
          name: "Substitute Shinigami",
          episodes: [{ order: 0, seasonNumber: 1, episodeNumber: 1 }],
        },
        {
          order: 3,
          name: "The Entry",
          episodes: [{ order: 0, seasonNumber: 1, episodeNumber: 21 }],
        },
      ],
    })
    expect(fetch.mock.calls[1]?.[0]?.url).toContain(
      "/tv/episode_group/tvdb-order"
    )
  })

  it("returns no TVDB order when the show has no type 1 TVDB group", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(
      Response.json({
        results: [{ id: "air-date", name: "TVDB Order", type: 6 }],
      })
    )
    const adapter = createTmdbAdapter({ fetch, token: "secret-token" })

    const result = await adapter.getTvdbEpisodeOrder(30_984)

    expect(result).toEqual({ kind: "success", value: undefined })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it("shares the Seasons mapping across episodes when TMDB uses continuous numbering", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({}, { status: 404 }))
      .mockResolvedValueOnce(Response.json({}, { status: 404 }))
      .mockResolvedValueOnce(
        Response.json({
          results: [
            { id: "cours", name: "Cours", type: 7 },
            { id: "unrelated", name: "Seasons", type: 1 },
            { id: "seasons", name: "Seasons", type: 6 },
          ],
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          groups: [
            { name: "Season 3", order: 2, episodes: [] },
            {
              name: "Season 2",
              order: 1,
              episodes: [
                {
                  name: "The Hunt",
                  order: 10,
                  season_number: 1,
                  episode_number: 35,
                  still_path: "/the-hunt.jpg",
                },
                {
                  name: "The Next Episode",
                  order: 11,
                  season_number: 1,
                  episode_number: 36,
                  still_path: "/next.jpg",
                },
              ],
            },
          ],
        })
      )
    const adapter = createTmdbAdapter({ fetch, token: "secret-token" })

    const [result, nextEpisode] = await Promise.all(
      [11, 12].map((episodeNumber) =>
        adapter.getTvEpisodeDetails({
          providerId: 220_542,
          seasonNumber: 2,
          episodeNumber,
        })
      )
    )

    expect(result).toMatchObject({
      kind: "success",
      value: {
        title: "The Hunt",
        stillPath: "/the-hunt.jpg",
        seasonNumber: 2,
        episodeNumber: 11,
      },
    })
    expect(nextEpisode).toMatchObject({
      kind: "success",
      value: { stillPath: "/next.jpg", seasonNumber: 2, episodeNumber: 12 },
    })
    expect(fetch).toHaveBeenCalledTimes(4)
    expect(fetch.mock.calls[3]?.[0]?.url).toContain("/tv/episode_group/seasons")
  })

  it.each([
    { episodes: [{ name: "Missing coordinates", order: 10 }] },
    {
      episodes: [
        { name: "Episode A", order: 10, season_number: 1, episode_number: 35 },
        { name: "Episode B", order: 10, season_number: 1, episode_number: 36 },
      ],
    },
  ])(
    "rejects an incomplete or ambiguous season mapping %#",
    async ({ episodes }) => {
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(Response.json({}, { status: 404 }))
        .mockResolvedValueOnce(
          Response.json({
            results: [{ id: "seasons", name: "Seasons", type: 6 }],
          })
        )
        .mockResolvedValueOnce(
          Response.json({ groups: [{ name: "Season 2", episodes }] })
        )
      const adapter = createTmdbAdapter({ fetch, token: "secret-token" })

      expect(
        await adapter.getTvEpisodeDetails({
          providerId: 220_542,
          seasonNumber: 2,
          episodeNumber: 11,
        })
      ).toMatchObject({ kind: "failure", failureKind: "permanent" })
    }
  )

  it("only requests the specified order when it differs from the canonical season", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ results: [] }), { status: 200 })
      )
    const adapter = createTmdbAdapter({ fetch, token: "secret-token" })

    const result = await adapter.getTvEpisodeDetails({
      providerId: 79_001,
      seasonNumber: 2,
      episodeNumber: 1,
      episodeGroupName: "Named Season",
      episodeGroupNumber: 3,
    })

    expect(result).toMatchObject({
      kind: "failure",
      failureKind: "permanent",
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0]?.[0]?.url).toContain("/tv/79001/episode_groups")
  })
})

describe("TMDB season episodes", () => {
  it("shares the season response between detail and episode lookups", async () => {
    const fetch = createFetch(
      Response.json({
        id: 207_468,
        name: "Specials",
        poster_path: "/specials.jpg",
        season_number: 0,
        episodes: [
          {
            name: "Sample Special",
            episode_number: 1,
            still_path: "/special.jpg",
          },
        ],
      })
    )
    const adapter = createTmdbAdapter({ fetch, token: "secret-token" })

    const [details, episodes] = await Promise.all([
      adapter.getTvSeasonDetails(207_468, 0),
      adapter.getTvSeasonEpisodes(207_468, 0),
    ])

    expect(details).toMatchObject({
      kind: "success",
      value: { title: "Specials", posterPath: "/specials.jpg" },
    })
    expect(episodes).toMatchObject({
      kind: "success",
      value: {
        posterPath: "/specials.jpg",
        episodes: [{ title: "Sample Special" }],
      },
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it("accepts a season response larger than the default 1 MiB cap", async () => {
    const largeResponse = `${" ".repeat(2 * 1024 * 1024)}${JSON.stringify({ episodes: [] })}`
    const adapter = createTmdbAdapter({
      fetch: createFetch(new Response(largeResponse)),
      token: "secret-token",
    })

    await expect(
      adapter.getTvSeasonEpisodes(207_468, 1)
    ).resolves.toMatchObject({
      kind: "success",
      value: { episodes: [] },
    })
  })

  it("lists a season's titled episodes with their stills and poster", async () => {
    const fetch = createFetch(
      new Response(
        JSON.stringify({
          poster_path: "/specials.jpg",
          overview: null,
          first_air_date: null,
          episodes: [
            {
              name: "Day 1: The Platoon Leaders' Real Feelings",
              episode_number: 33,
              still_path: "/s0e33.jpg",
            },
            { name: null, episode_number: 34, still_path: "/untitled.jpg" },
            { name: "Zero", episode_number: 0 },
          ],
        }),
        { status: 200 }
      )
    )
    const adapter = createTmdbAdapter({ fetch, token: "secret-token" })

    const result = await adapter.getTvSeasonEpisodes(207_468, 0)

    expect(result).toEqual({
      kind: "success",
      value: {
        posterPath: "/specials.jpg",
        episodes: [
          {
            seasonNumber: 0,
            episodeNumber: 33,
            title: "Day 1: The Platoon Leaders' Real Feelings",
            stillPath: "/s0e33.jpg",
          },
        ],
      },
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
