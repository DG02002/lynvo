import { describe, expect, it, vi } from "vitest"

import type { MediaArtworkRequest } from "../../shared/api-contracts"
import { lookupMediaArtwork } from "../../workers/media-metadata/media-artwork-lookup"
import { requestUrl } from "../support/request-inspection"

interface TmdbStubResultItem {
  readonly id?: number | string
  readonly type?: number
  readonly title?: string
  readonly original_title?: string
  readonly name?: string
  readonly first_air_date?: string
  readonly release_date?: string
  readonly poster_path?: string | null
}

interface TmdbStubCollectionPart {
  readonly title?: string
  readonly original_title?: string
  readonly release_date?: string
}

interface TmdbStubPayload {
  readonly title?: string
  readonly first_air_date?: string
  readonly origin_country?: ReadonlyArray<string>
  readonly genres?: ReadonlyArray<{ name: string }>
  readonly content_ratings?: {
    results: ReadonlyArray<{ iso_3166_1: string; rating: string }>
  }
  readonly id?: number
  readonly name?: string
  readonly poster_path?: string | null
  readonly parts?: ReadonlyArray<TmdbStubCollectionPart>
  readonly still_path?: string | null
  readonly season_number?: number
  readonly episode_number?: number
  readonly status_message?: string
  readonly titles?: ReadonlyArray<{ readonly title: string }>
  readonly results?: ReadonlyArray<TmdbStubResultItem>
  readonly groups?: ReadonlyArray<TmdbStubEpisodeGroup>
  readonly seasons?: ReadonlyArray<{
    readonly season_number: number
    readonly name: string
  }>
  readonly episodes?: ReadonlyArray<TmdbStubEpisode>
}

interface TmdbStubEpisodeGroup {
  readonly name?: string
  readonly order?: number
  readonly episodes?: ReadonlyArray<TmdbStubEpisode>
}

interface TmdbStubEpisode {
  readonly id?: number
  readonly name?: string
  readonly order?: number
  readonly still_path?: string | null
  readonly season_number?: number
  readonly episode_number?: number
}

interface TmdbStubRoute {
  readonly urlIncludes: string
  readonly payload: TmdbStubPayload
  readonly status?: number
}

const jsonResponse = (payload: TmdbStubPayload, status = 200): Response =>
  new Response(JSON.stringify(payload), { status })

const createUrlRoutingFetch = (routes: ReadonlyArray<TmdbStubRoute>) =>
  vi.fn(async (input: RequestInfo | URL) => {
    const url = requestUrl(input)
    const route = routes.find((candidate) =>
      url.includes(candidate.urlIncludes)
    )
    if (!route) {
      return jsonResponse({ status_message: `No route for ${url}` })
    }
    return jsonResponse(route.payload, route.status)
  })

const BLEACH_TVDB_ORDER_GROUP_ID = "663fb548c10d4be3e80b2f6d"

const bleachTvdbOrderGroupsRoute: TmdbStubRoute = {
  urlIncludes: "/tv/30984/episode_groups",
  payload: {
    results: [
      {
        id: BLEACH_TVDB_ORDER_GROUP_ID,
        name: "TVDB Order",
        type: 1,
      },
    ],
  },
}

/**
 * Release S2E1 is TVDB numbering for canonical TMDB S1E21. The Specials group
 * sorts first, so regular release season 2 maps to the second regular group.
 */
const createBleachArtworkFetch = (episodeGroupsRoute: TmdbStubRoute) =>
  createUrlRoutingFetch([
    {
      urlIncludes: "/search/tv?",
      payload: {
        results: [
          {
            id: 30_984,
            name: "Bleach",
            first_air_date: "2004-10-05",
            poster_path: "/bleach-tybw-show.jpg",
          },
        ],
      },
    },
    {
      urlIncludes: "/tv/30984/season/1/episode/21",
      payload: {
        id: 1001,
        name: "The Entry",
        still_path: "/bleach-s1e21.jpg",
        season_number: 1,
        episode_number: 21,
      },
    },
    {
      urlIncludes: "/tv/30984/season/2/episode/1",
      payload: {
        id: 2001,
        name: "The Sample Premiere",
        still_path: "/bleach-s2e1.jpg",
        season_number: 2,
        episode_number: 1,
      },
    },
    {
      urlIncludes: "/tv/30984/season/1/episode/1",
      payload: {
        id: 1000,
        name: "Substitute Shinigami",
        still_path: "/bleach-s1e1.jpg",
        season_number: 1,
        episode_number: 1,
      },
    },
    {
      urlIncludes: "/tv/30984/season/1",
      payload: {
        id: 3001,
        name: "Bleach",
        poster_path: "/bleach-original-season.jpg",
        season_number: 1,
      },
    },
    {
      urlIncludes: "/tv/30984/season/2",
      payload: {
        id: 3002,
        name: "Thousand-Year Blood War",
        poster_path: "/bleach-tybw-season.jpg",
        season_number: 2,
      },
    },
    episodeGroupsRoute,
    {
      urlIncludes: `/tv/episode_group/${BLEACH_TVDB_ORDER_GROUP_ID}`,
      payload: {
        groups: [
          {
            name: "Specials",
            order: 1,
            episodes: [
              {
                id: 900,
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
            ],
          },
        ],
      },
    },
  ])

const bleachShowCandidate = {
  providerId: 30_984,
  title: "Bleach",
  year: 2004,
  mediaKind: "tv",
  posterPath: "/bleach-tybw-show.jpg",
}

describe("Media artwork lookup", () => {
  it("returns empty results when the provider credential is absent", async () => {
    const fetch = vi.fn()

    const results = await lookupMediaArtwork(
      {},
      [{ title: "Example Movie", year: 2026 }],
      { fetch }
    )

    expect(results).toEqual([{}])
    expect(fetch).not.toHaveBeenCalled()
  })

  it("resolves movie posters with the work genres from details", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/search/movie?",
        payload: {
          results: [
            {
              id: 42,
              title: "Example Movie",
              release_date: "2026-01-01",
              poster_path: "/m.jpg",
            },
          ],
        },
      },
      {
        urlIncludes: "/movie/42",
        payload: {
          id: 42,
          title: "Example Movie",
          poster_path: "/m.jpg",
          genres: [{ name: "Thriller" }],
        },
      },
    ])

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [{ title: "Example Movie", year: 2026 }],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/m.jpg",
        genres: ["Thriller"],
        identity: { providerId: 42, title: "Example Movie", year: 2026 },
        candidates: [
          {
            providerId: 42,
            title: "Example Movie",
            year: 2026,
            mediaKind: "movie",
            posterPath: "/m.jpg",
          },
        ],
      },
    ])
  })

  it("attaches the show genres to season posters", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/search/tv?",
        payload: {
          results: [{ id: 31, name: "Example Show", poster_path: "/show.jpg" }],
        },
      },
      {
        urlIncludes: "/tv/31/season/2",
        payload: {
          id: 31,
          name: "Season 2",
          poster_path: "/season.jpg",
          season_number: 2,
        },
      },
      {
        urlIncludes: "/tv/31",
        payload: {
          id: 31,
          name: "Example Show",
          poster_path: "/show.jpg",
          origin_country: ["US"],
          genres: [{ name: "Drama" }, { name: "Crime" }],
          content_ratings: {
            results: [{ iso_3166_1: "US", rating: "TV-MA" }],
          },
        },
      },
    ])

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [{ mediaKind: "tv", title: "Example Show", seasonNumber: 2 }],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/season.jpg",
        genres: ["Drama", "Crime"],
        contentRating: "TV-MA",
        identity: { providerId: 31, title: "Example Show" },
        candidates: [
          {
            providerId: 31,
            title: "Example Show",
            mediaKind: "tv",
            posterPath: "/show.jpg",
          },
        ],
      },
    ])
  })

  it.each([
    { status: 503, isFailed: true },
    { status: 404, isFailed: false },
  ])(
    "does not use a show poster after transient season details fail ($status)",
    async ({ status, isFailed }) => {
      const fetch = createUrlRoutingFetch([
        {
          urlIncludes: "/search/tv?",
          payload: {
            results: [
              { id: 31, name: "Example Show", poster_path: "/show.jpg" },
            ],
          },
        },
        {
          urlIncludes: "/tv/31/season/2/episode/5",
          payload: {
            id: 315,
            name: "Episode Five",
            still_path: "/episode.jpg",
            season_number: 2,
            episode_number: 5,
          },
        },
        {
          urlIncludes: "/tv/31/season/2",
          payload: { status_message: "Season lookup failed" },
          status,
        },
      ])

      const [result] = await lookupMediaArtwork(
        { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
        [{ title: "Example Show", seasonNumber: 2, episodeNumber: 5 }],
        { fetch }
      )

      if (isFailed) {
        expect(result).toEqual({ failed: true })
      } else {
        expect(result).toMatchObject({
          posterPath: "/show.jpg",
          stillPath: "/episode.jpg",
        })
      }
    }
  )

  it("resolves episode stills through the tv search and episode details", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/search/tv?",
        payload: {
          results: [{ id: 7, name: "Example Show", poster_path: "/s.jpg" }],
        },
      },
      {
        urlIncludes: "/season/2/episode/5",
        payload: {
          id: 71,
          name: "Example Show",
          still_path: "/e.jpg",
          season_number: 2,
          episode_number: 5,
        },
      },
    ])

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [{ title: "Example Show", seasonNumber: 2, episodeNumber: 5 }],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/s.jpg",
        stillPath: "/e.jpg",
        episodeTitle: "Example Show",
        identity: { providerId: 7, title: "Example Show" },
        candidates: [
          {
            providerId: 7,
            title: "Example Show",
            mediaKind: "tv",
            posterPath: "/s.jpg",
          },
        ],
      },
    ])
  })

  it("maps a release season through the TVDB order group", async () => {
    const fetch = createBleachArtworkFetch(bleachTvdbOrderGroupsRoute)

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [
        {
          mediaKind: "tv",
          title: "Bleach",
          year: 2004,
          seasonNumber: 2,
          episodeNumber: 1,
        },
      ],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/bleach-original-season.jpg",
        stillPath: "/bleach-s1e21.jpg",
        episodeTitle: "The Entry",
        identity: { providerId: 30_984, title: "Bleach", year: 2004 },
        candidates: [bleachShowCandidate],
      },
    ])
    const requestedUrls = fetch.mock.calls.map(([input]) => requestUrl(input))
    expect(
      requestedUrls.filter((url) =>
        url.includes("/tv/30984/season/2/episode/1")
      )
    ).toEqual([])
  })

  it("maps S01E01 past a Specials-first TVDB group", async () => {
    const fetch = createBleachArtworkFetch(bleachTvdbOrderGroupsRoute)

    const [result] = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [
        {
          mediaKind: "tv",
          title: "Bleach",
          year: 2004,
          seasonNumber: 1,
          episodeNumber: 1,
        },
      ],
      { fetch }
    )

    expect(result).toMatchObject({
      posterPath: "/bleach-original-season.jpg",
      stillPath: "/bleach-s1e1.jpg",
      episodeTitle: "Substitute Shinigami",
    })
  })

  it("does not search seasons by title after a transient TVDB failure", async () => {
    const fetch = createBleachArtworkFetch({
      urlIncludes: "/tv/30984/episode_groups",
      payload: { status_message: "Too many requests." },
      status: 429,
    })

    const [result] = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [
        {
          mediaKind: "tv",
          title: "Bleach",
          year: 2004,
          seasonNumber: 2,
          episodeNumber: 1,
          episodeTitle: "The Entry",
        },
      ],
      { fetch }
    )

    expect(result).toEqual({ failed: true })
    expect(
      fetch.mock.calls.some(([input]) =>
        requestUrl(input).includes("/tv/30984/season/")
      )
    ).toBe(false)
  })

  it("treats a missing TVDB episode as unmapped rather than failed", async () => {
    const fetch = createBleachArtworkFetch(bleachTvdbOrderGroupsRoute)

    const [result] = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [
        {
          mediaKind: "tv",
          title: "Bleach",
          year: 2004,
          seasonNumber: 1,
          episodeNumber: 2,
        },
      ],
      { fetch }
    )

    expect(result).not.toEqual({ failed: true })
    expect(result).toHaveProperty("candidates")
  })

  it("maps a release season poster through the TVDB order group", async () => {
    const fetch = createBleachArtworkFetch(bleachTvdbOrderGroupsRoute)

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [{ mediaKind: "tv", title: "Bleach", year: 2004, seasonNumber: 2 }],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/bleach-original-season.jpg",
        identity: { providerId: 30_984, title: "Bleach", year: 2004 },
        candidates: [bleachShowCandidate],
      },
    ])
  })

  it("fails a regular season lookup when TMDB season details are transiently unavailable", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/search/tv?",
        payload: {
          results: [{ id: 31, name: "Example Show", poster_path: "/show.jpg" }],
        },
      },
      {
        urlIncludes: "/tv/31/episode_groups",
        payload: {
          results: [{ id: "air-date", name: "Original Air Date", type: 6 }],
        },
      },
      {
        urlIncludes: "/tv/31/season/2",
        payload: { status_message: "Season lookup failed" },
        status: 503,
      },
    ])

    const [result] = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [{ mediaKind: "tv", title: "Example Show", seasonNumber: 2 }],
      { fetch }
    )

    expect(result).toEqual({ failed: true })
    expect(
      fetch.mock.calls.some(([input]) =>
        requestUrl(input).includes("append_to_response=content_ratings")
      )
    ).toBe(false)
  })

  it("keeps canonical coordinates when no TVDB order group exists", async () => {
    const fetch = createBleachArtworkFetch({
      urlIncludes: "/tv/30984/episode_groups",
      payload: {
        results: [{ id: "air-date-group", name: "Original Air Date", type: 1 }],
      },
    })

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [
        {
          mediaKind: "tv",
          title: "Bleach",
          year: 2004,
          seasonNumber: 2,
          episodeNumber: 1,
        },
      ],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/bleach-tybw-season.jpg",
        stillPath: "/bleach-s2e1.jpg",
        episodeTitle: "The Sample Premiere",
        identity: { providerId: 30_984, title: "Bleach", year: 2004 },
        candidates: [bleachShowCandidate],
      },
    ])
  })

  it("keeps canonical coordinates when the TVDB order group list fails", async () => {
    const fetch = createBleachArtworkFetch({
      urlIncludes: "/tv/30984/episode_groups",
      payload: { status_message: "The resource was not found." },
      status: 404,
    })

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [
        {
          mediaKind: "tv",
          title: "Bleach",
          year: 2004,
          seasonNumber: 2,
          episodeNumber: 1,
        },
      ],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/bleach-tybw-season.jpg",
        stillPath: "/bleach-s2e1.jpg",
        episodeTitle: "The Sample Premiere",
        identity: { providerId: 30_984, title: "Bleach", year: 2004 },
        candidates: [bleachShowCandidate],
      },
    ])
  })

  it("fails instead of using canonical coordinates when the TVDB order group is rate limited", async () => {
    const fetch = createBleachArtworkFetch({
      urlIncludes: "/tv/30984/episode_groups",
      payload: { status_message: "Too many requests." },
      status: 429,
    })

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [
        {
          mediaKind: "tv",
          title: "Bleach",
          year: 2004,
          seasonNumber: 2,
          episodeNumber: 1,
        },
      ],
      { fetch }
    )

    expect(results).toEqual([{ failed: true }])
  })

  it("resolves show posters through the tv search for tv title requests", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/search/tv?",
        payload: {
          results: [{ id: 9, name: "Example Show", poster_path: "/tv.jpg" }],
        },
      },
    ])

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [{ mediaKind: "tv", title: "Example Show" }],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/tv.jpg",
        identity: { providerId: 9, title: "Example Show" },
        candidates: [
          {
            providerId: 9,
            title: "Example Show",
            mediaKind: "tv",
            posterPath: "/tv.jpg",
          },
        ],
      },
    ])
  })

  it("resolves show folder posters when TMDB uses an ampersand", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/search/tv?",
        payload: {
          results: [
            {
              id: 549,
              name: "Law & Order",
              first_air_date: "1990-09-13",
              poster_path: "/law-and-order.jpg",
            },
          ],
        },
      },
      {
        urlIncludes: "/tv/549",
        payload: {
          id: 549,
          name: "Law & Order",
          first_air_date: "1990-09-13",
          poster_path: "/law-and-order.jpg",
        },
      },
    ])

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [
        {
          mediaKind: "tv",
          title: "Law and Order",
          year: 1990,
          requireExactTitleMatch: true,
        },
      ],
      { fetch }
    )

    expect(results[0]).toMatchObject({
      posterPath: "/law-and-order.jpg",
      identity: { providerId: 549, title: "Law & Order", year: 1990 },
    })
  })

  it("does not use a fuzzy title for an exact show folder lookup", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/search/tv?",
        payload: {
          results: [
            {
              id: 1396,
              name: "Breaking Bad",
              poster_path: "/breaking-bad.jpg",
            },
          ],
        },
      },
    ])

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [
        {
          mediaKind: "tv",
          title: "Breaking Ba",
          requireExactTitleMatch: true,
        },
      ],
      { fetch }
    )

    expect(results[0]).toEqual({
      candidates: [
        {
          providerId: 1396,
          title: "Breaking Bad",
          mediaKind: "tv",
          posterPath: "/breaking-bad.jpg",
        },
      ],
    })
    expect(fetch).toHaveBeenCalledOnce()
  })

  it("returns empty artwork when no search result matches", async () => {
    const fetch = createUrlRoutingFetch([
      { urlIncludes: "/search/movie?", payload: { results: [] } },
    ])

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [{ title: "Unknown Movie" }],
      { fetch }
    )

    expect(results).toEqual([{}])
  })

  it("still offers picker candidates when nothing confidently matches", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/search/movie?",
        payload: {
          results: [{ id: 5, title: "Unrelated Hit", poster_path: "/u.jpg" }],
        },
      },
    ])

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [{ title: "Unknown Movie" }],
      { fetch }
    )

    expect(results).toEqual([
      {
        candidates: [
          {
            providerId: 5,
            title: "Unrelated Hit",
            mediaKind: "movie",
            posterPath: "/u.jpg",
          },
        ],
      },
    ])
  })

  it("resolves stored identities by provider id without title matching", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/movie/42",
        payload: { id: 42, title: "Picked Movie", poster_path: "/p.jpg" },
      },
    ])

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [{ title: "Wrong Guess", mediaKind: "movie", providerId: 42 }],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/p.jpg",
        identity: { providerId: 42, title: "Picked Movie" },
      },
    ])
    expect(requestUrl(fetch.mock.calls[0]?.[0])).toContain("/movie/42")
  })

  it("resolves anime subtitle titles through the parent show's named season", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/search/tv?",
        payload: {
          results: [
            {
              id: 30_000,
              name: "Sample Show",
              poster_path: "/sample-show.jpg",
            },
          ],
        },
      },
      {
        urlIncludes: "/tv/30000/season/2",
        payload: {
          id: 30_000,
          name: "Sample Arc",
          poster_path: "/sample-season-poster.jpg",
          season_number: 2,
        },
      },
      {
        urlIncludes: "/tv/30000",
        payload: {
          id: 30_000,
          seasons: [
            { season_number: 0, name: "Specials" },
            { season_number: 1, name: "Sample Show" },
            { season_number: 2, name: "Sample Arc" },
          ],
        },
      },
    ])

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [
        {
          mediaKind: "tv",
          title: "Sample Show Sample Arc",
          seasonNumber: 4,
        },
      ],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/sample-season-poster.jpg",
        identity: { providerId: 30_000, title: "Sample Show" },
        candidates: [
          {
            providerId: 30_000,
            title: "Sample Show",
            mediaKind: "tv",
            posterPath: "/sample-show.jpg",
          },
        ],
      },
    ])
  })

  it("fails a subtitle-season lookup when the matched season is transiently unavailable", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/search/tv?",
        payload: {
          results: [
            {
              id: 30_000,
              name: "Sample Show",
              poster_path: "/sample-show.jpg",
            },
          ],
        },
      },
      {
        urlIncludes: "/tv/30000/season/2",
        payload: { status_message: "Season lookup failed" },
        status: 503,
      },
      {
        urlIncludes: "/tv/30000",
        payload: {
          seasons: [
            { season_number: 0, name: "Specials" },
            { season_number: 1, name: "Sample Show" },
            { season_number: 2, name: "Sample Arc" },
          ],
        },
      },
    ])

    const [result] = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [{ mediaKind: "tv", title: "Sample Show Sample Arc", seasonNumber: 4 }],
      { fetch }
    )

    expect(result).toEqual({ failed: true })
  })

  it("resolves named-season episode titles and stills through episode groups", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/search/tv?",
        payload: {
          results: [
            {
              id: 30_000,
              name: "Sample Show",
              poster_path: "/sample-show.jpg",
            },
          ],
        },
      },
      {
        urlIncludes: "/tv/30000/season/2/episode/1",
        payload: {
          id: 3_000_001,
          name: "The Sample Battle",
          still_path: "/sample-episode-1.jpg",
          season_number: 2,
          episode_number: 1,
        },
      },
      {
        urlIncludes: "/tv/30000/episode_groups",
        payload: {
          results: [
            {
              id: "tybw-season-split",
              name: "Platform Season Split (Sample Arc)",
            },
          ],
        },
      },
      {
        urlIncludes: "/tv/episode_group/tybw-season-split",
        payload: {
          groups: [
            {
              name: "The First Cour",
              order: 3,
              episodes: [
                {
                  id: 3_000_002,
                  name: "A",
                  order: 0,
                  still_path: "/sample-episode-2.jpg",
                  season_number: 2,
                  episode_number: 27,
                },
              ],
            },
            {
              name: "The Second Cour",
              order: 4,
              episodes: [
                {
                  id: 3_000_003,
                  name: "TAG OF SAMPLES",
                  order: 0,
                  still_path: "/sample-episode-3.jpg",
                  season_number: 2,
                  episode_number: 41,
                },
              ],
            },
          ],
        },
      },
      {
        urlIncludes: "/tv/30000/season/2",
        payload: {
          id: 30_000,
          name: "Sample Arc",
          poster_path: "/sample-season-poster.jpg",
          season_number: 2,
        },
      },
      {
        urlIncludes: "/tv/30000",
        payload: {
          id: 30_000,
          seasons: [
            { season_number: 0, name: "Specials" },
            { season_number: 1, name: "Sample Show" },
            { season_number: 2, name: "Sample Arc" },
          ],
        },
      },
    ])

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [
        {
          mediaKind: "tv",
          title: "Sample Show Sample Arc",
          seasonNumber: 3,
          episodeNumber: 1,
        },
        {
          mediaKind: "tv",
          title: "Sample Show Sample Arc",
          seasonNumber: 4,
          episodeNumber: 1,
        },
      ],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/sample-season-poster.jpg",
        stillPath: "/sample-episode-2.jpg",
        episodeTitle: "A",
        identity: { providerId: 30_000, title: "Sample Show" },
        candidates: [
          {
            providerId: 30_000,
            title: "Sample Show",
            mediaKind: "tv",
            posterPath: "/sample-show.jpg",
          },
        ],
      },
      {
        posterPath: "/sample-season-poster.jpg",
        stillPath: "/sample-episode-3.jpg",
        episodeTitle: "TAG OF SAMPLES",
        identity: { providerId: 30_000, title: "Sample Show" },
        candidates: [
          {
            providerId: 30_000,
            title: "Sample Show",
            mediaKind: "tv",
            posterPath: "/sample-show.jpg",
          },
        ],
      },
    ])
  })

  it("keeps artwork empty when no parent season name covers the query remainder", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/search/tv?",
        payload: {
          results: [
            {
              id: 30_000,
              name: "Sample Show",
              poster_path: "/sample-show.jpg",
            },
          ],
        },
      },
      {
        urlIncludes: "/tv/30000",
        payload: {
          id: 30_000,
          seasons: [{ season_number: 1, name: "Sample Show" }],
        },
      },
    ])

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [{ mediaKind: "tv", title: "Sample Show Unrelated Words" }],
      { fetch }
    )

    expect(results).toEqual([
      {
        candidates: [
          {
            providerId: 30_000,
            title: "Sample Show",
            mediaKind: "tv",
            posterPath: "/sample-show.jpg",
          },
        ],
      },
    ])
  })

  it("prefers the unfiltered search when the year only yields a fuzzy match", async () => {
    // Season packs stamp the season's year, not the show's premiere year:
    // the 2024 filter hides the real 2022 "The Bear" and only a token-subset
    // title ("...Big Bear Challenge") survives it.
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "first_air_date_year=2024",
        payload: {
          results: [
            {
              id: 252_179,
              name: "The Hungry Games: Alaska's Big Bear Challenge",
              poster_path: "/wrong.jpg",
            },
          ],
        },
      },
      {
        urlIncludes: "/search/tv?",
        payload: {
          results: [
            {
              id: 136_315,
              name: "The Bear",
              poster_path: "/the-bear.jpg",
            },
          ],
        },
      },
      {
        urlIncludes: "/tv/136315/season/3",
        payload: {
          id: 136_315,
          name: "Season 3",
          poster_path: "/the-bear-s03.jpg",
          season_number: 3,
        },
      },
      {
        urlIncludes: "/tv/136315",
        payload: {
          id: 136_315,
          name: "The Bear",
          poster_path: "/the-bear.jpg",
          genres: [{ name: "Comedy" }, { name: "Drama" }],
        },
      },
    ])

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [{ mediaKind: "tv", title: "The Bear", year: 2024, seasonNumber: 3 }],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/the-bear-s03.jpg",
        genres: ["Comedy", "Drama"],
        identity: { providerId: 136_315, title: "The Bear" },
        candidates: [
          {
            providerId: 136_315,
            title: "The Bear",
            mediaKind: "tv",
            posterPath: "/the-bear.jpg",
          },
        ],
      },
    ])
  })

  it.each([
    {
      title: "Dr Dolittle",
      canonicalTitle: "Doctor Dolittle",
      alias: "Dr. Dolittle",
      year: 1998,
      providerId: 3050,
      wrongId: 1_624_324,
    },
    {
      title: "Harry Potter and the Sorcerer's Stone",
      canonicalTitle: "Harry Potter and the Philosopher's Stone",
      alias: "Harry Potter and the Sorcerer's Stone",
      year: 2001,
      providerId: 671,
      wrongId: 99_999,
    },
  ])(
    "resolves the dated movie through the alternate title $title",
    async ({ title, canonicalTitle, alias, year, providerId, wrongId }) => {
      const fetch = createUrlRoutingFetch([
        {
          urlIncludes: `year=${year}`,
          payload: {
            results: [
              {
                id: providerId,
                title: canonicalTitle,
                release_date: `${year}-06-26`,
                poster_path: "/correct.jpg",
              },
            ],
          },
        },
        {
          urlIncludes: `/movie/${providerId}/alternative_titles`,
          payload: { titles: [{ title: alias }] },
        },
        {
          urlIncludes: "/search/movie?",
          payload: {
            results: [{ id: wrongId, title, poster_path: "/wrong.jpg" }],
          },
        },
      ])

      const results = await lookupMediaArtwork(
        { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
        [{ mediaKind: "movie", title, year }],
        { fetch }
      )

      expect(results[0]).toMatchObject({
        identity: { providerId, title: canonicalTitle, year },
        posterPath: "/correct.jpg",
      })
    }
  )

  it.each([
    { originalTitle: "Taksi Şoförü", expectedId: 103 },
    { originalTitle: "Taxi Driver", expectedId: undefined },
  ])(
    "uses a unique original title to break a dated display-title tie %#",
    async ({ originalTitle, expectedId }) => {
      const fetch = createUrlRoutingFetch([
        {
          urlIncludes: "/search/movie?",
          payload: {
            results: [
              {
                id: 612_176,
                title: "Taxi Driver",
                original_title: originalTitle,
                release_date: "1976-09-01",
                poster_path: "/turkish-film.jpg",
              },
              {
                id: 103,
                title: "Taxi Driver",
                original_title: "Taxi Driver",
                release_date: "1976-02-09",
                poster_path: "/taxi-driver.jpg",
              },
            ],
          },
        },
      ])
      const [result] = await lookupMediaArtwork(
        { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
        [{ mediaKind: "movie", title: "Taxi Driver", year: 1976 }],
        { fetch }
      )

      expect(result?.identity?.providerId).toBe(expectedId)
      expect(result?.candidates).toHaveLength(2)
    }
  )

  it("offers undated and wrong-year movies as candidates without selecting a poster", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "year=1998",
        payload: { results: [] },
      },
      {
        urlIncludes: "/search/movie?",
        payload: {
          results: [
            { id: 42, title: "Feature", poster_path: "/undated.jpg" },
            {
              id: 43,
              title: "Feature",
              release_date: "2001-01-01",
              poster_path: "/wrong-year.jpg",
            },
          ],
        },
      },
    ])

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [{ mediaKind: "movie", title: "Feature", year: 1998 }],
      { fetch }
    )

    expect(results).toEqual([
      {
        candidates: [
          {
            providerId: 42,
            title: "Feature",
            mediaKind: "movie",
            posterPath: "/undated.jpg",
          },
          {
            providerId: 43,
            title: "Feature",
            year: 2001,
            mediaKind: "movie",
            posterPath: "/wrong-year.jpg",
          },
        ],
      },
    ])
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

interface TmdbPathRoute {
  readonly payload: TmdbStubPayload
  readonly status?: number
}

/**
 * Routes by exact TMDB path. An unrouted path answers 404, which the adapter
 * reads as a permanent miss, the same as TMDB does for a missing season.
 */
const createTmdbPathFetch = (routes: Record<string, TmdbPathRoute>) =>
  vi.fn(async (input: RequestInfo | URL) => {
    const { pathname } = new URL(requestUrl(input))
    const route = routes[pathname.replace(/^\/3/, "")]
    if (!route) {
      return jsonResponse({ status_message: "Not found" }, 404)
    }
    return jsonResponse(route.payload, route.status)
  })

const KAIJU_SHOW_ID = 207_468

const kaijuSearchRoute: TmdbPathRoute = {
  payload: {
    results: [
      {
        id: KAIJU_SHOW_ID,
        name: "Kaiju No. 8",
        first_air_date: "2024-04-13",
        poster_path: "/kaiju-show.jpg",
      },
    ],
  },
}

const kaijuSeasonListRoute: TmdbPathRoute = {
  payload: {
    id: KAIJU_SHOW_ID,
    seasons: [
      { season_number: 0, name: "Specials" },
      { season_number: 1, name: "Season 1" },
    ],
  },
}

const kaijuSpecialsRoute: TmdbPathRoute = {
  payload: {
    poster_path: "/kaiju-specials.jpg",
    episodes: [
      {
        name: "Narumi's Week at Work - Day 1: The Platoon Leaders' Real Feelings",
        episode_number: 33,
        still_path: "/kaiju-s0e33.jpg",
      },
      {
        name: "Narumi's Week at Work - Day 2: The Vice-Captain's Troubles",
        episode_number: 34,
        still_path: "/kaiju-s0e34.jpg",
      },
      {
        name: "Recap - Episode 1",
        episode_number: 1,
        still_path: "/kaiju-s0e1.jpg",
      },
    ],
  },
}

const kaijuSeason1Episodes = [
  { name: "The Ambush", episode_number: 1, still_path: "/kaiju-s1e1.jpg" },
  { name: "Rough Patch", episode_number: 14, still_path: "/kaiju-s1e14.jpg" },
]

const createKaijuFetch = ({
  season1Episodes = kaijuSeason1Episodes,
  extraRoutes = {},
}: {
  readonly season1Episodes?: ReadonlyArray<TmdbStubEpisode>
  readonly extraRoutes?: Record<string, TmdbPathRoute>
} = {}) =>
  createTmdbPathFetch({
    "/search/tv": kaijuSearchRoute,
    [`/tv/${KAIJU_SHOW_ID}`]: kaijuSeasonListRoute,
    [`/tv/${KAIJU_SHOW_ID}/season/0`]: kaijuSpecialsRoute,
    [`/tv/${KAIJU_SHOW_ID}/season/1`]: {
      payload: {
        id: 2071,
        name: "Season 1",
        season_number: 1,
        poster_path: "/kaiju-season-1.jpg",
        episodes: season1Episodes,
      },
    },
    ...extraRoutes,
  })

const kaijuShowIdentity = {
  providerId: KAIJU_SHOW_ID,
  title: "Kaiju No. 8",
  year: 2024,
}

const kaijuShowCandidate = {
  ...kaijuShowIdentity,
  mediaKind: "tv",
  posterPath: "/kaiju-show.jpg",
}

const seasonEpisodeRequest = (
  seasonNumber: number,
  episodeNumber: number,
  episodeTitle: string
) => ({
  title: "Kaiju No 8",
  seasonNumber,
  episodeNumber,
  episodeTitle,
})

describe("Episode title fallback", () => {
  it("matches a filename title to the episode TMDB files under Specials by suffix", async () => {
    const fetch = createKaijuFetch()

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(4, 1, "The Platoon Leaders Real Feelings")],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/kaiju-specials.jpg",
        stillPath: "/kaiju-s0e33.jpg",
        episodeTitle:
          "Narumi's Week at Work - Day 1: The Platoon Leaders' Real Feelings",
        seasonNumber: 0,
        episodeNumber: 33,
        identity: kaijuShowIdentity,
        candidates: [kaijuShowCandidate],
      },
    ])
  })

  it("prefers an exact title in another season over a suffix match", async () => {
    const fetch = createKaijuFetch({
      season1Episodes: [
        {
          name: "The Platoon Leaders Real Feelings",
          episode_number: 9,
          still_path: "/kaiju-s1e9.jpg",
        },
      ],
    })

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(2, 3, "The Platoon Leaders Real Feelings")],
      { fetch }
    )

    expect(results[0]).toMatchObject({
      posterPath: "/kaiju-season-1.jpg",
      stillPath: "/kaiju-s1e9.jpg",
      episodeTitle: "The Platoon Leaders Real Feelings",
      seasonNumber: 1,
      episodeNumber: 9,
    })
  })

  it("selects nothing when the title matches episodes in more than one place", async () => {
    const fetch = createKaijuFetch({
      season1Episodes: [
        {
          name: "Hoshina's Week at Work - Day 2: The Vice-Captain's Troubles",
          episode_number: 2,
          still_path: "/kaiju-s1e2.jpg",
        },
      ],
    })

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(4, 2, "The Vice-Captains Troubles")],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/kaiju-show.jpg",
        identity: kaijuShowIdentity,
        candidates: [kaijuShowCandidate],
      },
    ])
  })

  it("does not search TMDB for a generic episode label", async () => {
    const fetch = createKaijuFetch()

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(4, 1, "Episode 1")],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/kaiju-show.jpg",
        identity: kaijuShowIdentity,
        candidates: [kaijuShowCandidate],
      },
    ])
    expect(
      fetch.mock.calls.some(
        (call) => new URL(requestUrl(call[0])).pathname === "/3/tv/207468"
      )
    ).toBe(false)
  })

  it("keeps the exact episode without any title search", async () => {
    const fetch = createKaijuFetch({
      extraRoutes: {
        [`/tv/${KAIJU_SHOW_ID}/season/1/episode/14`]: {
          payload: {
            id: 9014,
            name: "Rough Patch",
            still_path: "/kaiju-exact-s1e14.jpg",
            season_number: 1,
            episode_number: 14,
          },
        },
      },
    })

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(1, 14, "Rough Patch")],
      { fetch }
    )

    expect(results[0]).toMatchObject({
      posterPath: "/kaiju-season-1.jpg",
      stillPath: "/kaiju-exact-s1e14.jpg",
      episodeTitle: "Rough Patch",
    })
    expect(results[0]).not.toHaveProperty("seasonNumber")
    expect(
      fetch.mock.calls.some((call) =>
        new URL(requestUrl(call[0])).pathname.startsWith(
          `/3/tv/${KAIJU_SHOW_ID}/season/0`
        )
      )
    ).toBe(false)
    expect(
      fetch.mock.calls.some(
        (call) =>
          new URL(requestUrl(call[0])).pathname === `/3/tv/${KAIJU_SHOW_ID}`
      )
    ).toBe(false)
  })

  it("keeps the show poster when no episode title matches", async () => {
    const fetch = createKaijuFetch()

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(4, 3, "A Title Nobody Used")],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/kaiju-show.jpg",
        identity: kaijuShowIdentity,
        candidates: [kaijuShowCandidate],
      },
    ])
  })

  it("searches the show's seasons once for several titled episodes in a batch", async () => {
    const fetch = createKaijuFetch()

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [
        seasonEpisodeRequest(4, 1, "The Platoon Leaders Real Feelings"),
        seasonEpisodeRequest(4, 2, "The Vice-Captains Troubles"),
      ],
      { fetch }
    )

    expect(results.map((result) => result.stillPath)).toEqual([
      "/kaiju-s0e33.jpg",
      "/kaiju-s0e34.jpg",
    ])
    const pathnames = fetch.mock.calls.map(
      (call) => new URL(requestUrl(call[0])).pathname
    )
    expect(
      pathnames.filter((path) => path === `/3/tv/${KAIJU_SHOW_ID}`)
    ).toHaveLength(1)
    expect(
      pathnames.filter((path) => path === `/3/tv/${KAIJU_SHOW_ID}/season/0`)
    ).toHaveLength(1)
  })

  it("does not cache a poster-only result when the title search fails transiently", async () => {
    const fetch = createKaijuFetch({
      extraRoutes: {
        [`/tv/${KAIJU_SHOW_ID}`]: {
          payload: { status_message: "Try again" },
          status: 503,
        },
      },
    })

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(4, 1, "The Platoon Leaders Real Feelings")],
      { fetch }
    )

    expect(results).toEqual([{ failed: true }])
  })

  it("stops later episode-title season batches after a transient season failure", async () => {
    const seasons = [0, 1, 2, 3, 4, 5].map((seasonNumber) => ({
      season_number: seasonNumber,
      name: seasonNumber === 0 ? "Specials" : `Season ${seasonNumber}`,
    }))
    const fetch = createTmdbPathFetch({
      "/search/tv": kaijuSearchRoute,
      [`/tv/${KAIJU_SHOW_ID}`]: {
        payload: { id: KAIJU_SHOW_ID, seasons },
      },
      [`/tv/${KAIJU_SHOW_ID}/episode_groups`]: { payload: { results: [] } },
      [`/tv/${KAIJU_SHOW_ID}/season/0`]: {
        payload: { status_message: "Too many requests" },
        status: 429,
      },
      [`/tv/${KAIJU_SHOW_ID}/season/1`]: { payload: { episodes: [] } },
      [`/tv/${KAIJU_SHOW_ID}/season/2`]: { payload: { episodes: [] } },
      [`/tv/${KAIJU_SHOW_ID}/season/3`]: { payload: { episodes: [] } },
      [`/tv/${KAIJU_SHOW_ID}/season/4`]: { payload: { episodes: [] } },
      [`/tv/${KAIJU_SHOW_ID}/season/5`]: { payload: { episodes: [] } },
    })

    const [result] = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(99, 1, "A Title Nobody Used")],
      { fetch }
    )

    expect(result).toEqual({ failed: true })
    expect(
      fetch.mock.calls.some(
        ([input]) =>
          new URL(requestUrl(input)).pathname ===
          `/3/tv/${KAIJU_SHOW_ID}/season/4`
      )
    ).toBe(false)
  })

  it("matches a single-word exact title to the Specials episode with the same name", async () => {
    const fetch = createKaijuFetch({
      extraRoutes: {
        [`/tv/${KAIJU_SHOW_ID}/season/0`]: {
          payload: {
            poster_path: "/kaiju-specials.jpg",
            episodes: [
              {
                name: "Special: Part 1",
                episode_number: 2,
                still_path: "/kaiju-s0e2.jpg",
              },
              {
                name: "Special: Part 2",
                episode_number: 3,
                still_path: "/kaiju-s0e3.jpg",
              },
            ],
          },
        },
      },
    })

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(2, 14, "Special Part 1")],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/kaiju-specials.jpg",
        stillPath: "/kaiju-s0e2.jpg",
        episodeTitle: "Special: Part 1",
        seasonNumber: 0,
        episodeNumber: 2,
        identity: kaijuShowIdentity,
        candidates: [kaijuShowCandidate],
      },
    ])
  })

  it("does not match a single-word title that only ends an episode title", async () => {
    const fetch = createKaijuFetch({
      extraRoutes: {
        [`/tv/${KAIJU_SHOW_ID}/season/0`]: {
          payload: {
            poster_path: "/kaiju-specials.jpg",
            episodes: [
              {
                name: "Bonus Special Part 1",
                episode_number: 2,
                still_path: "/kaiju-s0e2.jpg",
              },
            ],
          },
        },
      },
    })

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(2, 14, "Special Part 1")],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/kaiju-show.jpg",
        identity: kaijuShowIdentity,
        candidates: [kaijuShowCandidate],
      },
    ])
  })

  it("selects nothing when a single-word exact title appears in two seasons", async () => {
    const fetch = createKaijuFetch({
      season1Episodes: [
        {
          name: "Special: Part 1",
          episode_number: 2,
          still_path: "/kaiju-s1e2.jpg",
        },
      ],
      extraRoutes: {
        [`/tv/${KAIJU_SHOW_ID}/season/0`]: {
          payload: {
            poster_path: "/kaiju-specials.jpg",
            episodes: [
              {
                name: "Special: Part 1",
                episode_number: 2,
                still_path: "/kaiju-s0e2.jpg",
              },
            ],
          },
        },
      },
    })

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(2, 14, "Special Part 1")],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/kaiju-show.jpg",
        identity: kaijuShowIdentity,
        candidates: [kaijuShowCandidate],
      },
    ])
  })

  it("resolves a short exact title to its unique episode in another season", async () => {
    const fetch = createKaijuFetch({
      season1Episodes: [
        { name: "Wall", episode_number: 19, still_path: "/kaiju-s1e19.jpg" },
      ],
    })

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(2, 19, "Wall")],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/kaiju-season-1.jpg",
        stillPath: "/kaiju-s1e19.jpg",
        episodeTitle: "Wall",
        seasonNumber: 1,
        episodeNumber: 19,
        identity: kaijuShowIdentity,
        candidates: [kaijuShowCandidate],
      },
    ])
  })

  it("keeps the show poster when a short exact title appears in two seasons", async () => {
    const fetch = createKaijuFetch({
      season1Episodes: [
        { name: "Wall", episode_number: 19, still_path: "/kaiju-s1e19.jpg" },
      ],
      extraRoutes: {
        [`/tv/${KAIJU_SHOW_ID}/season/0`]: {
          payload: {
            poster_path: "/kaiju-specials.jpg",
            episodes: [
              {
                name: "Wall",
                episode_number: 3,
                still_path: "/kaiju-s0e3.jpg",
              },
            ],
          },
        },
      },
    })

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(2, 19, "Wall")],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/kaiju-show.jpg",
        identity: kaijuShowIdentity,
        candidates: [kaijuShowCandidate],
      },
    ])
  })

  it("does not match a short title that only ends a longer episode title", async () => {
    const fetch = createKaijuFetch({
      season1Episodes: [
        {
          name: "The Great Wall",
          episode_number: 19,
          still_path: "/kaiju-s1e19.jpg",
        },
      ],
    })

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(2, 19, "Wall")],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/kaiju-show.jpg",
        identity: kaijuShowIdentity,
        candidates: [kaijuShowCandidate],
      },
    ])
  })

  it("does not search TMDB for an episode label with a number", async () => {
    const fetch = createKaijuFetch()

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(4, 3, "Ep 3")],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/kaiju-show.jpg",
        identity: kaijuShowIdentity,
        candidates: [kaijuShowCandidate],
      },
    ])
    expect(
      fetch.mock.calls.some(
        (call) =>
          new URL(requestUrl(call[0])).pathname === `/3/tv/${KAIJU_SHOW_ID}`
      )
    ).toBe(false)
  })

  it("does not search TMDB for a bare part label", async () => {
    const fetch = createKaijuFetch()

    const results = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [seasonEpisodeRequest(4, 2, "Part 2")],
      { fetch }
    )

    expect(results).toEqual([
      {
        posterPath: "/kaiju-show.jpg",
        identity: kaijuShowIdentity,
        candidates: [kaijuShowCandidate],
      },
    ])
    expect(
      fetch.mock.calls.some((call) =>
        new URL(requestUrl(call[0])).pathname.startsWith(
          `/3/tv/${KAIJU_SHOW_ID}/season/0`
        )
      )
    ).toBe(false)
    expect(
      fetch.mock.calls.some(
        (call) =>
          new URL(requestUrl(call[0])).pathname === `/3/tv/${KAIJU_SHOW_ID}`
      )
    ).toBe(false)
  })

  it("keeps a dated candidate when its alternative-title endpoint returns 404", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/search/movie?",
        payload: {
          results: [
            {
              id: 3050,
              title: "Doctor Dolittle",
              release_date: "1998-06-26",
              poster_path: "/doctor-dolittle.jpg",
            },
          ],
        },
      },
      {
        urlIncludes: "/movie/3050/alternative_titles",
        payload: { status_message: "Not found" },
        status: 404,
      },
    ])

    const [result] = await lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      [{ mediaKind: "movie", title: "Dr Dolittle", year: 1998 }],
      { fetch }
    )

    expect(result).toEqual({
      candidates: [
        {
          providerId: 3050,
          title: "Doctor Dolittle",
          year: 1998,
          mediaKind: "movie",
          posterPath: "/doctor-dolittle.jpg",
        },
      ],
    })
  })
})

describe("Collection artwork lookup", () => {
  const COLLECTION_ID = 9100
  const SAGA_PARTS: Array<TmdbStubCollectionPart> = [
    {
      title: "Sample Saga One",
      original_title: "Sample Saga One",
      release_date: "2001-11-16",
    },
    {
      title: "Sample Saga Two",
      original_title: "Sample Saga Two",
      release_date: "2002-11-15",
    },
    {
      title: "Sample Saga Three",
      original_title: "Sample Saga Three",
      release_date: "2004-06-04",
    },
    {
      title: "Sample Saga Four",
      original_title: "Sample Saga Four",
      release_date: "2005-11-18",
    },
    {
      title: "Sample Saga Five",
      original_title: "Sample Saga Five",
      release_date: "2007-07-11",
    },
    {
      title: "Sample Saga Six",
      original_title: "Sample Saga Six",
      release_date: "2009-07-15",
    },
    {
      title: "Sample Saga Seven",
      original_title: "Sample Saga Seven",
      release_date: "2010-11-19",
    },
    {
      title: "Sample Saga Eight",
      original_title: "Sample Saga Eight",
      release_date: "2011-07-15",
    },
  ]
  const sagaMembers = [
    { title: "Sample Saga One", year: 2001 },
    { title: "Sample Saga Two", year: 2002 },
  ]

  const collectionSearchRoute = (
    query: string,
    results: Array<TmdbStubResultItem>
  ) => ({
    urlIncludes: `/search/collection?query=${query.replaceAll(" ", "+")}`,
    payload: { results },
  })

  const collectionRoute = (
    id: number,
    parts: ReadonlyArray<TmdbStubCollectionPart>,
    posterPath: string | null = "/collection.jpg"
  ): TmdbStubRoute => ({
    urlIncludes: `/collection/${id}`,
    payload: {
      id,
      name: "Sample Saga Collection",
      poster_path: posterPath,
      parts,
    },
  })

  const sagaSearchRoute = (query = "Sample Saga") =>
    collectionSearchRoute(query, [
      { id: COLLECTION_ID, name: "Sample Saga Collection" },
    ])

  const lookupWith = (
    fetch: ReturnType<typeof createUrlRoutingFetch>,
    requests: ReadonlyArray<MediaArtworkRequest>
  ) =>
    lookupMediaArtwork(
      { TMDB_API_READ_ACCESS_TOKEN: "secret-token" },
      requests,
      {
        fetch,
      }
    )

  // Without queries the request is a collection folder whose queries were never
  // derived; the Worker must then read nothing.
  const collectionRequest = (
    collectionQueries: ReadonlyArray<string> | undefined,
    collectionMembers = sagaMembers
  ): MediaArtworkRequest => {
    const request: MediaArtworkRequest = {
      title: "Sample Saga Folder",
      collectionMembers,
    }
    return collectionQueries === undefined
      ? request
      : { ...request, collectionQueries }
  }

  it("resolves the collection poster when every folder film is a part", async () => {
    const fetch = createUrlRoutingFetch([
      sagaSearchRoute(),
      collectionRoute(COLLECTION_ID, SAGA_PARTS),
    ])

    const results = await lookupWith(fetch, [
      collectionRequest(["Sample Saga"]),
    ])

    expect(results).toEqual([
      {
        posterPath: "/collection.jpg",
        collection: {
          providerId: COLLECTION_ID,
          title: "Sample Saga Collection",
        },
      },
    ])
  })

  it("resolves a folder holding only some of the collection's parts", async () => {
    const fetch = createUrlRoutingFetch([
      sagaSearchRoute(),
      collectionRoute(COLLECTION_ID, SAGA_PARTS),
    ])
    const fourOfEight = [
      { title: "Sample Saga Two", year: 2002 },
      { title: "Sample Saga Four", year: 2005 },
      { title: "Sample Saga Six", year: 2009 },
      { title: "Sample Saga Eight", year: 2011 },
    ]

    const results = await lookupWith(fetch, [
      collectionRequest(["Sample Saga"], fourOfEight),
    ])

    expect(results).toEqual([
      {
        posterPath: "/collection.jpg",
        collection: {
          providerId: COLLECTION_ID,
          title: "Sample Saga Collection",
        },
      },
    ])
  })

  it("matches a Roman part numeral in a filename to TMDB's digit", async () => {
    const fetch = createUrlRoutingFetch([
      sagaSearchRoute(),
      collectionRoute(COLLECTION_ID, [
        {
          title: "Sample Saga Finale: Part 1",
          original_title: "Sample Saga Finale: Part 1",
          release_date: "2010-11-19",
        },
        {
          title: "Sample Saga Finale: Part 2",
          original_title: "Sample Saga Finale: Part 2",
          release_date: "2011-07-15",
        },
      ]),
    ])

    const results = await lookupWith(fetch, [
      collectionRequest(
        ["Sample Saga"],
        [
          { title: "Sample Saga Finale - Part I", year: 2010 },
          { title: "Sample Saga Finale - Part II", year: 2011 },
        ]
      ),
    ])

    expect(results).toEqual([
      {
        posterPath: "/collection.jpg",
        collection: {
          providerId: COLLECTION_ID,
          title: "Sample Saga Collection",
        },
      },
    ])
  })

  it("resolves no artwork when one folder film is not a part of the collection", async () => {
    const fetch = createUrlRoutingFetch([
      sagaSearchRoute(),
      collectionRoute(COLLECTION_ID, SAGA_PARTS),
    ])

    const results = await lookupWith(fetch, [
      collectionRequest(
        ["Sample Saga"],
        [...sagaMembers, { title: "Unrelated Film", year: 2001 }]
      ),
    ])

    expect(results).toEqual([{}])
  })

  it("matches a film by its original title", async () => {
    const fetch = createUrlRoutingFetch([
      sagaSearchRoute(),
      collectionRoute(COLLECTION_ID, [
        {
          title: "Sample Saga: Opening",
          original_title: "Sample Saga One",
          release_date: "2001-11-16",
        },
        { title: "Sample Saga Two", release_date: "2002-11-15" },
      ]),
    ])

    const results = await lookupWith(fetch, [
      collectionRequest(["Sample Saga"]),
    ])

    expect(results).toEqual([
      {
        posterPath: "/collection.jpg",
        collection: {
          providerId: COLLECTION_ID,
          title: "Sample Saga Collection",
        },
      },
    ])
  })

  it("treats a stated year as matching within one year only", async () => {
    const fetch = createUrlRoutingFetch([
      sagaSearchRoute(),
      collectionRoute(COLLECTION_ID, SAGA_PARTS),
    ])

    const results = await lookupWith(fetch, [
      collectionRequest(
        ["Sample Saga"],
        [
          { title: "Sample Saga One", year: 2001 },
          { title: "Sample Saga Two", year: 2004 },
        ]
      ),
    ])

    expect(results).toEqual([{}])
  })

  it("resolves no artwork when the collection has no poster", async () => {
    const fetch = createUrlRoutingFetch([
      sagaSearchRoute(),
      collectionRoute(COLLECTION_ID, SAGA_PARTS, null),
    ])

    const results = await lookupWith(fetch, [
      collectionRequest(["Sample Saga"]),
    ])

    expect(results).toEqual([{}])
  })

  it("resolves no artwork and reads no collection when no search result matches the query", async () => {
    const fetch = createUrlRoutingFetch([
      collectionSearchRoute("Sample Saga", [
        { id: COLLECTION_ID, name: "Unrelated Collection" },
      ]),
      collectionRoute(COLLECTION_ID, SAGA_PARTS),
    ])

    const results = await lookupWith(fetch, [
      collectionRequest(["Sample Saga"]),
    ])

    expect(results).toEqual([{}])
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it("considers only the top three collection search results", async () => {
    const fetch = createUrlRoutingFetch([
      collectionSearchRoute("Sample Saga", [
        { id: 9201, name: "Other Collection" },
        { id: 9202, name: "Another Collection" },
        { id: 9203, name: "Third Collection" },
        { id: COLLECTION_ID, name: "Sample Saga" },
      ]),
      collectionRoute(COLLECTION_ID, SAGA_PARTS),
    ])

    const results = await lookupWith(fetch, [
      collectionRequest(["Sample Saga"]),
    ])

    expect(results).toEqual([{}])
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it("tries the second query after the first finds no verified collection", async () => {
    const fetch = createUrlRoutingFetch([
      collectionSearchRoute("Sample Saga Films", [
        { id: 9301, name: "Sample Saga Films" },
      ]),
      collectionRoute(9301, [
        { title: "Unrelated Film", release_date: "2001-01-01" },
      ]),
      sagaSearchRoute("Sample Saga"),
      collectionRoute(COLLECTION_ID, SAGA_PARTS),
    ])

    const results = await lookupWith(fetch, [
      collectionRequest(["Sample Saga Films", "Sample Saga"]),
    ])

    expect(results).toEqual([
      {
        posterPath: "/collection.jpg",
        collection: {
          providerId: COLLECTION_ID,
          title: "Sample Saga Collection",
        },
      },
    ])
  })

  it.each([
    {
      label: "a 404",
      route: {
        urlIncludes: "/collection/9301",
        payload: { status_message: "not found" },
        status: 404,
      },
    },
    {
      label: "an incomplete collection",
      route: {
        urlIncludes: "/collection/9301",
        payload: { id: 9301, name: "", poster_path: null, parts: [] },
      },
    },
  ])("tries the second query after $label", async ({ route }) => {
    const fetch = createUrlRoutingFetch([
      collectionSearchRoute("First Query", [{ id: 9301, name: "First Query" }]),
      route,
      sagaSearchRoute("Sample Saga"),
      collectionRoute(COLLECTION_ID, SAGA_PARTS),
    ])

    const results = await lookupWith(fetch, [
      collectionRequest(["First Query", "Sample Saga"]),
    ])

    expect(results).toEqual([
      {
        posterPath: "/collection.jpg",
        collection: {
          providerId: COLLECTION_ID,
          title: "Sample Saga Collection",
        },
      },
    ])
    expect(fetch).toHaveBeenCalledTimes(4)
  })

  it("treats permanent failures for every query as an empty result", async () => {
    const fetch = createUrlRoutingFetch([
      {
        urlIncludes: "/search/collection?query=First+Query",
        payload: { status_message: "not found" },
        status: 404,
      },
      {
        urlIncludes: "/search/collection?query=Second+Query",
        payload: { status_message: "not found" },
        status: 404,
      },
    ])

    const results = await lookupWith(fetch, [
      collectionRequest(["First Query", "Second Query"]),
    ])

    expect(results).toEqual([{}])
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it("stops at the first verified collection without searching the second query", async () => {
    const fetch = createUrlRoutingFetch([
      sagaSearchRoute("Sample Saga"),
      collectionRoute(COLLECTION_ID, SAGA_PARTS),
      sagaSearchRoute("Sample Saga Films"),
    ])

    await lookupWith(fetch, [
      collectionRequest(["Sample Saga", "Sample Saga Films"]),
    ])

    const requestedUrls = fetch.mock.calls.map(([input]) => requestUrl(input))
    expect(
      requestedUrls.some((url) => url.includes("query=Sample+Saga+Films"))
    ).toBe(false)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it("bounds a lookup to two searches and two collection reads", async () => {
    const fetch = createUrlRoutingFetch([
      collectionSearchRoute("First Query", [{ id: 9401, name: "First Query" }]),
      collectionRoute(9401, [
        { title: "Unrelated Film", release_date: "2001-01-01" },
      ]),
      collectionSearchRoute("Second Query", [
        { id: 9402, name: "Second Query" },
      ]),
      collectionRoute(9402, [
        { title: "Unrelated Film", release_date: "2001-01-01" },
      ]),
    ])

    const results = await lookupWith(fetch, [
      collectionRequest(["First Query", "Second Query"]),
    ])

    expect(results).toEqual([{}])
    expect(fetch).toHaveBeenCalledTimes(4)
  })

  it("resolves no artwork for a keyword folder when one of its films is a stray", async () => {
    const fetch = createUrlRoutingFetch([
      sagaSearchRoute("Sample Saga"),
      collectionRoute(COLLECTION_ID, SAGA_PARTS),
    ])

    const results = await lookupWith(fetch, [
      collectionRequest(
        ["Sample Saga"],
        [...sagaMembers, { title: "Stray Film", year: 2003 }]
      ),
    ])

    expect(results).toEqual([{}])
  })

  it("makes no TMDB request for a collection request without queries", async () => {
    const fetch = createUrlRoutingFetch([
      sagaSearchRoute(),
      collectionRoute(COLLECTION_ID, SAGA_PARTS),
    ])

    const results = await lookupWith(fetch, [collectionRequest(undefined)])

    expect(results).toEqual([{}])
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([429, 503])(
    "reports a transient search failure (%s) instead of negative-caching",
    async (status) => {
      const fetch = createUrlRoutingFetch([
        {
          urlIncludes: "/search/collection?query=Sample+Saga",
          payload: { status_message: "upstream unavailable" },
          status,
        },
      ])

      const results = await lookupWith(fetch, [
        collectionRequest(["Sample Saga"]),
      ])

      expect(results).toEqual([{ failed: true }])
    }
  )

  it("reports a transient collection read failure instead of negative-caching", async () => {
    const fetch = createUrlRoutingFetch([
      sagaSearchRoute(),
      {
        urlIncludes: `/collection/${COLLECTION_ID}`,
        payload: { status_message: "upstream unavailable" },
        status: 503,
      },
    ])

    const results = await lookupWith(fetch, [
      collectionRequest(["Sample Saga"]),
    ])

    expect(results).toEqual([{ failed: true }])
  })
})
