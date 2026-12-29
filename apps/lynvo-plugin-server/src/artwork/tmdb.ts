import {
  list,
  nullable,
  numeric,
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import type { Decoder } from "@dg02002/lynvo-plugin-server-protocol/decoder"

import { getGenreNames } from "./genres"
import type { ArtworkReader, ArtworkReadResult } from "./reader"

const TMDB_ATTRIBUTION = "TMDB"
const TMDB_SEASONS_GROUP_TYPE = 6
const TMDB_TVDB_ORDER_GROUP_TYPE = 1

interface TmdbSearchPayload {
  readonly results?: ReadonlyArray<TmdbSearchPayloadItem>
}

interface TmdbSearchPayloadItem {
  readonly id?: number
  readonly title?: string
  readonly name?: string
  readonly original_title?: string
  readonly original_name?: string
  readonly release_date?: string
  readonly first_air_date?: string
  readonly poster_path?: string | null
  readonly overview?: string
}

interface TmdbContentRatingRegionPayload {
  readonly iso_3166_1?: string | null
  readonly rating?: string | null
}

interface TmdbReleaseDateRegionPayload {
  readonly iso_3166_1?: string | null
  readonly release_dates?: ReadonlyArray<{
    readonly certification?: string | null
  }> | null
}

interface CollectionPayload {
  readonly id?: number
  readonly name?: string | null
  readonly poster_path?: string | null
  readonly parts?: ReadonlyArray<{
    readonly title?: string | null
    readonly original_title?: string | null
    readonly release_date?: string | null
  }> | null
}

interface TmdbDetailsPayload {
  readonly id?: number
  readonly title?: string | null
  readonly name?: string | null
  readonly overview?: string | null
  readonly release_date?: string | null
  readonly first_air_date?: string | null
  readonly poster_path?: string | null
  readonly backdrop_path?: string | null
  readonly still_path?: string | null
  readonly season_number?: number
  readonly episode_number?: number
  readonly genres?: ReadonlyArray<{ readonly name?: string | null }>
  readonly keywords?: {
    readonly results?: ReadonlyArray<{ readonly name?: string | null }> | null
    readonly keywords?: ReadonlyArray<{ readonly name?: string | null }> | null
  }
  readonly origin_country?: ReadonlyArray<string | null> | null
  readonly production_countries?: ReadonlyArray<{
    readonly iso_3166_1?: string | null
  }> | null
  readonly content_ratings?: {
    readonly results?: ReadonlyArray<TmdbContentRatingRegionPayload> | null
  }
  readonly release_dates?: {
    readonly results?: ReadonlyArray<TmdbReleaseDateRegionPayload> | null
  }
  readonly episodes?: ReadonlyArray<{
    readonly name?: string | null
    readonly episode_number?: number
    readonly still_path?: string | null
  }>
}

interface TmdbEpisodeGroupListPayload {
  readonly results?: ReadonlyArray<{
    readonly id?: string
    readonly name?: string | null
    readonly type?: number
  }>
}

interface TmdbShowPayload {
  readonly episode_groups?: TmdbEpisodeGroupListPayload
  readonly seasons?: ReadonlyArray<{
    readonly season_number?: number
    readonly name?: string | null
  }>
}

interface TmdbEpisodeGroupPayload {
  readonly groups?: ReadonlyArray<{
    readonly name?: string | null
    readonly order?: number
    readonly episodes?: ReadonlyArray<
      TmdbDetailsPayload & {
        readonly order?: number
      }
    >
  }>
}

export interface TmdbSearchResult {
  readonly providerId: number
  readonly title: string
  readonly originalTitle?: string
  readonly year?: number
  readonly posterPath?: string
  readonly overview?: string
}

interface TmdbSeasonSummary {
  readonly seasonNumber: number
  readonly name: string
}

interface TmdbSeasonEpisode {
  readonly seasonNumber: number
  readonly episodeNumber: number
  readonly title: string
  readonly stillPath?: string
}

interface TmdbSeasonEpisodes {
  readonly posterPath?: string
  readonly episodes: ReadonlyArray<TmdbSeasonEpisode>
}

export interface TmdbCollectionPart {
  readonly title?: string
  readonly originalTitle?: string
  readonly year?: number
}

export interface TmdbCollection {
  readonly providerId: number
  readonly title: string
  readonly posterPath?: string
  readonly parts: ReadonlyArray<TmdbCollectionPart>
}

interface TmdbMediaMetadata {
  readonly kind: "movie" | "tv" | "season" | "episode"
  readonly providerId: number
  readonly title: string
  readonly overview?: string
  readonly year?: number
  readonly posterPath?: string
  readonly backdropPath?: string
  readonly stillPath?: string
  readonly genres?: Array<string>
  readonly contentRating?: string
  readonly seasonNumber?: number
  readonly episodeNumber?: number
  readonly attribution: "TMDB"
}

export interface TmdbAdapter {
  readonly searchMovie: (
    title: string,
    year?: number
  ) => Promise<TmdbAdapterResult<ReadonlyArray<TmdbSearchResult>>>
  readonly searchTv: (
    title: string,
    year?: number
  ) => Promise<TmdbAdapterResult<ReadonlyArray<TmdbSearchResult>>>
  readonly searchCollection: (
    query: string
  ) => Promise<TmdbAdapterResult<ReadonlyArray<TmdbSearchResult>>>
  readonly getCollection: (
    providerId: number
  ) => Promise<TmdbAdapterResult<TmdbCollection>>
  readonly getMovieDetails: (
    providerId: number
  ) => Promise<TmdbAdapterResult<TmdbMediaMetadata>>
  readonly getMovieAlternativeTitles: (
    providerId: number
  ) => Promise<TmdbAdapterResult<ReadonlyArray<{ readonly title: string }>>>
  readonly getTvDetails: (
    providerId: number
  ) => Promise<TmdbAdapterResult<TmdbMediaMetadata>>
  readonly getTvSeasonDetails: (
    providerId: number,
    seasonNumber: number
  ) => Promise<TmdbAdapterResult<TmdbMediaMetadata>>
  readonly getTvSeasonList: (
    providerId: number
  ) => Promise<TmdbAdapterResult<ReadonlyArray<TmdbSeasonSummary>>>
  readonly getTvSeasonEpisodes: (
    providerId: number,
    seasonNumber: number
  ) => Promise<TmdbAdapterResult<TmdbSeasonEpisodes>>
  readonly getTvEpisodeDetails: (
    request: TmdbEpisodeDetailsRequest
  ) => Promise<TmdbAdapterResult<TmdbMediaMetadata>>
  readonly getTvdbEpisodeOrder: (
    providerId: number
  ) => Promise<TmdbAdapterResult<TvdbEpisodeOrder | undefined>>
}

interface TvdbEpisodeOrderEpisode {
  readonly order: number
  readonly seasonNumber: number
  readonly episodeNumber: number
}

interface TvdbEpisodeOrderGroup {
  readonly order: number
  readonly name?: string
  readonly episodes: ReadonlyArray<TvdbEpisodeOrderEpisode>
}

type TvdbEpisodeOrder = ReadonlyArray<TvdbEpisodeOrderGroup>

interface TmdbEpisodeDetailsRequest {
  readonly providerId: number
  readonly seasonNumber: number
  readonly episodeNumber: number
  readonly episodeGroupName?: string
  readonly episodeGroupNumber?: number
}

export type TmdbAdapterResult<Value> = ArtworkReadResult<Value>

const searchPayloadSchema = struct({
  results: optional(
    list(
      struct({
        id: optional(numeric),
        title: optional(text),
        name: optional(text),
        original_title: optional(text),
        original_name: optional(text),
        release_date: optional(text),
        first_air_date: optional(text),
        poster_path: optional(nullable(text)),
        overview: optional(text),
      })
    )
  ),
})

const movieAlternativeTitlesSchema = struct({
  titles: optional(nullable(list(struct({ title: optional(nullable(text)) })))),
})

const collectionPayloadSchema = struct({
  id: optional(numeric),
  name: optional(nullable(text)),
  poster_path: optional(nullable(text)),
  parts: optional(
    nullable(
      list(
        struct({
          title: optional(nullable(text)),
          original_title: optional(nullable(text)),
          release_date: optional(nullable(text)),
        })
      )
    )
  ),
})

const namedListSchema = list(struct({ name: optional(nullable(text)) }))

const detailsFields = {
  id: optional(numeric),
  title: optional(nullable(text)),
  name: optional(nullable(text)),
  overview: optional(nullable(text)),
  release_date: optional(nullable(text)),
  first_air_date: optional(nullable(text)),
  poster_path: optional(nullable(text)),
  backdrop_path: optional(nullable(text)),
  still_path: optional(nullable(text)),
  season_number: optional(numeric),
  episode_number: optional(numeric),
  episodes: optional(
    list(
      struct({
        name: optional(nullable(text)),
        episode_number: optional(numeric),
        still_path: optional(nullable(text)),
      })
    )
  ),
  genres: optional(namedListSchema),
  keywords: optional(
    struct({
      results: optional(nullable(namedListSchema)),
      keywords: optional(nullable(namedListSchema)),
    })
  ),
  origin_country: optional(nullable(list(nullable(text)))),
  production_countries: optional(
    nullable(
      list(
        struct({
          iso_3166_1: optional(nullable(text)),
        })
      )
    )
  ),
  content_ratings: optional(
    struct({
      results: optional(
        nullable(
          list(
            struct({
              iso_3166_1: optional(nullable(text)),
              rating: optional(nullable(text)),
            })
          )
        )
      ),
    })
  ),
  release_dates: optional(
    struct({
      results: optional(
        nullable(
          list(
            struct({
              iso_3166_1: optional(nullable(text)),
              release_dates: optional(
                nullable(
                  list(
                    struct({
                      certification: optional(nullable(text)),
                    })
                  )
                )
              ),
            })
          )
        )
      ),
    })
  ),
}

const detailsPayloadSchema = struct(detailsFields)

const episodeGroupListPayloadSchema = struct({
  results: optional(
    list(
      struct({
        id: optional(text),
        name: optional(nullable(text)),
        type: optional(numeric),
      })
    )
  ),
})

const showPayloadSchema = struct({
  id: optional(numeric),
  seasons: optional(
    list(
      struct({
        season_number: optional(numeric),
        name: optional(nullable(text)),
      })
    )
  ),
  episode_groups: optional(episodeGroupListPayloadSchema),
})

const episodeGroupPayloadSchema = struct({
  groups: optional(
    list(
      struct({
        name: optional(nullable(text)),
        order: optional(numeric),
        episodes: optional(
          list(
            struct({
              ...detailsFields,
              order: optional(numeric),
            })
          )
        ),
      })
    )
  ),
})

const getYear = (date: string | null | undefined): number | undefined => {
  const year = date?.slice(0, 4)
  if (!year || !/^\d{4}$/.test(year)) {
    return undefined
  }
  return Number(year)
}

const isInteger = (value: number | undefined): value is number =>
  Number.isInteger(value)

const normalizeEpisodeGroupName = (
  name: string | null | undefined
): string | undefined =>
  name
    ?.normalize("NFKC")
    .toLocaleLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim()

const toSearchResult = (
  item: TmdbSearchPayloadItem
): TmdbSearchResult | undefined => {
  if (!item.id || item.id <= 0) {
    return undefined
  }
  const title = (item.title ?? item.name)?.trim()
  if (!title) {
    return undefined
  }
  const posterPath = item.poster_path ?? undefined
  return {
    providerId: item.id,
    title,
    originalTitle:
      item.original_title?.trim() || item.original_name?.trim() || undefined,
    year: getYear(item.release_date ?? item.first_air_date),
    posterPath,
    overview: item.overview?.trim() || undefined,
  }
}

const AGES_BEHIND_LETTERS: ReadonlyMap<string, number> = new Map([
  ["US TV-MA", 17],
  ["US R", 17],
  ["IN A", 18],
  ["CA R", 18],
  ["AU M", 15],
  ["NZ M", 16],
])

const withAge = ([region, rating]: readonly [string, string]): string => {
  const age = AGES_BEHIND_LETTERS.get(`${region} ${rating}`)
  return age === undefined ? rating : `${rating} ${age}+`
}

const selectContentRating = (
  payload: TmdbDetailsPayload,
  mediaKind: "movie" | "tv",
  preferredRegion: string | undefined
): string | undefined => {
  const ratingsByRegion = new Map<string, string>()
  if (mediaKind === "tv") {
    for (const region of payload.content_ratings?.results ?? []) {
      const rating = region.rating?.trim()
      if (region.iso_3166_1 && rating) {
        ratingsByRegion.set(region.iso_3166_1, rating)
      }
    }
  } else {
    for (const region of payload.release_dates?.results ?? []) {
      const certification = (region.release_dates ?? [])
        .map((release) => release.certification?.trim())
        .find(Boolean)
      if (region.iso_3166_1 && certification) {
        ratingsByRegion.set(region.iso_3166_1, certification)
      }
    }
  }
  const ratings = [...ratingsByRegion]
  const selected =
    ratings.find(([region]) => region === preferredRegion) ??
    ratings.find(([region]) => region === "US") ??
    ratings[0]
  return selected && withAge(selected)
}

const toCollection = (
  payload: CollectionPayload,
  fallbackProviderId: number
): TmdbCollection | undefined => {
  const title = payload.name?.trim()
  if (!title) {
    return undefined
  }
  return {
    providerId: payload.id ?? fallbackProviderId,
    title,
    posterPath: payload.poster_path ?? undefined,
    parts: (payload.parts ?? []).flatMap((part) => {
      const partTitle = part.title?.trim() || undefined
      const partOriginalTitle = part.original_title?.trim() || undefined
      return partTitle || partOriginalTitle
        ? [
            {
              title: partTitle,
              originalTitle: partOriginalTitle,
              year: getYear(part.release_date),
            },
          ]
        : []
    }),
  }
}

const toMediaMetadata = (
  payload: TmdbDetailsPayload,
  kind: TmdbMediaMetadata["kind"],
  fallbackProviderId: number
): TmdbMediaMetadata | undefined => {
  const providerId = payload.id ?? fallbackProviderId
  const title = (payload.title ?? payload.name)?.trim()
  if (!providerId || providerId <= 0 || !title) {
    return undefined
  }
  const genres = getGenreNames(payload)
  const preferredRegion =
    kind === "movie"
      ? ((payload.production_countries ?? []).find(
          (country) => country.iso_3166_1
        )?.iso_3166_1 ?? undefined)
      : ((payload.origin_country ?? []).find(
          (country) => country !== null && country !== undefined
        ) ?? undefined)
  return {
    kind,
    providerId,
    title,
    overview: payload.overview?.trim() || undefined,
    year: getYear(payload.release_date ?? payload.first_air_date),
    posterPath: payload.poster_path ?? undefined,
    backdropPath: payload.backdrop_path ?? undefined,
    stillPath: payload.still_path ?? undefined,
    genres: genres.length > 0 ? genres : undefined,
    contentRating: selectContentRating(
      payload,
      kind === "movie" ? "movie" : "tv",
      preferredRegion
    ),
    seasonNumber: payload.season_number,
    episodeNumber: payload.episode_number,
    attribution: TMDB_ATTRIBUTION,
  }
}

const toDetailsResult = (
  response: TmdbAdapterResult<TmdbDetailsPayload>,
  kind: TmdbMediaMetadata["kind"],
  providerId: number
): TmdbAdapterResult<TmdbMediaMetadata> => {
  if (response.kind !== "success") {
    return response
  }
  const value = toMediaMetadata(response.value, kind, providerId)
  return value
    ? { kind: "success", value }
    : {
        kind: "failure",
        failureKind: "permanent",
        message: "TMDB returned incomplete metadata",
      }
}

export const createTmdbAdapter = (read: ArtworkReader): TmdbAdapter => {
  const requestJson = <Value>(
    path: string,
    schema: Decoder<Value>
  ): Promise<TmdbAdapterResult<Value>> => read(`/tmdb${path}`, schema)

  const getSearchResponse = (path: string) =>
    requestJson<TmdbSearchPayload>(path, searchPayloadSchema)

  const search = async (
    endpoint: "movie" | "tv" | "collection",
    title: string,
    year?: number
  ): Promise<TmdbAdapterResult<ReadonlyArray<TmdbSearchResult>>> => {
    const query = new URLSearchParams({ query: title })
    if (year && endpoint !== "collection") {
      query.set(
        endpoint === "movie" ? "year" : "first_air_date_year",
        String(year)
      )
    }
    const response = await getSearchResponse(
      `/search/${endpoint}?${query.toString()}`
    )
    if (response.kind !== "success") {
      return response
    }
    return {
      kind: "success",
      value: (response.value.results ?? []).flatMap((item) => {
        const result = toSearchResult(item)
        return result ? [result] : []
      }),
    }
  }

  const details = async (
    path: string,
    kind: TmdbMediaMetadata["kind"],
    providerId: number
  ): Promise<TmdbAdapterResult<TmdbMediaMetadata>> =>
    toDetailsResult(
      await requestJson<TmdbDetailsPayload>(path, detailsPayloadSchema),
      kind,
      providerId
    )

  const getShow = (providerId: number) =>
    requestJson<TmdbShowPayload>(`/tv/${providerId}`, showPayloadSchema)

  const getEpisodeGroupList = async (
    providerId: number
  ): Promise<TmdbAdapterResult<TmdbEpisodeGroupListPayload>> => {
    const show = await getShow(providerId)
    return show.kind === "success"
      ? { kind: "success", value: show.value.episode_groups ?? {} }
      : show
  }

  const getEpisodeGroup = (groupId: string) =>
    requestJson<TmdbEpisodeGroupPayload>(
      `/tv/episode_group/${groupId}`,
      episodeGroupPayloadSchema
    )

  const getCollectionPayload = (path: string) =>
    requestJson<CollectionPayload>(path, collectionPayloadSchema)

  const getTvSeasonPayload = (path: string) =>
    requestJson<TmdbDetailsPayload>(path, detailsPayloadSchema)

  const alternativeEpisodeDetails = async (
    request: TmdbEpisodeDetailsRequest
  ): Promise<TmdbAdapterResult<TmdbMediaMetadata>> => {
    const {
      providerId,
      seasonNumber,
      episodeGroupNumber: requestedEpisodeGroupNumber,
      episodeNumber,
      episodeGroupName,
    } = request
    const episodeGroupNumber = requestedEpisodeGroupNumber ?? seasonNumber
    const groupList = await getEpisodeGroupList(providerId)
    if (groupList.kind !== "success") {
      return groupList
    }
    const normalizedGroupName = normalizeEpisodeGroupName(episodeGroupName)
    const namedSeasonSplitGroup = normalizedGroupName
      ? (groupList.value.results ?? []).find((group) => {
          const normalizedProviderGroupName = normalizeEpisodeGroupName(
            group.name
          )
          return Boolean(
            group.id &&
            normalizedProviderGroupName?.includes("season split") &&
            normalizedProviderGroupName.includes(normalizedGroupName)
          )
        })
      : undefined
    const partsGroup = (groupList.value.results ?? []).find(
      (group) => group.id && group.name?.trim().toLocaleLowerCase() === "parts"
    )
    const seasonsGroup =
      requestedEpisodeGroupNumber === undefined && !episodeGroupName
        ? (groupList.value.results ?? []).find(
            (group) =>
              group.id &&
              group.type === TMDB_SEASONS_GROUP_TYPE &&
              group.name?.trim().toLocaleLowerCase() === "seasons"
          )
        : undefined
    const episodeGroup = namedSeasonSplitGroup ?? seasonsGroup ?? partsGroup
    if (!episodeGroup?.id) {
      return {
        kind: "failure",
        failureKind: "permanent",
        message: "TMDB returned no matching episode group",
      }
    }
    const episodeGroups = await getEpisodeGroup(episodeGroup.id)
    if (episodeGroups.kind !== "success") {
      return episodeGroups
    }
    const matchingGroups = (episodeGroups.value.groups ?? []).filter(
      (group) => {
        const name = group.name?.trim().toLocaleLowerCase()
        return seasonsGroup
          ? name === `season ${seasonNumber}`
          : group.order === episodeGroupNumber ||
              name === `part ${episodeGroupNumber}`
      }
    )
    const matchingEpisodes = (
      matchingGroups.length === 1 ? (matchingGroups[0]?.episodes ?? []) : []
    ).filter((candidate) => candidate.order === episodeNumber - 1)
    const [episode] = matchingEpisodes
    const metadata =
      episode &&
      matchingEpisodes.length === 1 &&
      (!seasonsGroup ||
        (Number.isInteger(episode.season_number) &&
          (episode.season_number ?? -1) >= 0 &&
          Number.isInteger(episode.episode_number) &&
          (episode.episode_number ?? 0) > 0))
        ? toMediaMetadata(episode, "episode", providerId)
        : undefined
    return metadata
      ? {
          kind: "success",
          value: {
            ...metadata,
            seasonNumber: episodeGroupNumber,
            episodeNumber,
          },
        }
      : {
          kind: "failure",
          failureKind: "permanent",
          message: "TMDB returned no matching episode group entry",
        }
  }

  const episodeDetails = async (
    request: TmdbEpisodeDetailsRequest
  ): Promise<TmdbAdapterResult<TmdbMediaMetadata>> => {
    const { providerId, seasonNumber, episodeNumber, episodeGroupNumber } =
      request
    if (
      episodeGroupNumber !== undefined &&
      episodeGroupNumber !== seasonNumber
    ) {
      return alternativeEpisodeDetails(request)
    }
    const season = await getTvSeasonPayload(
      `/tv/${providerId}/season/${seasonNumber}`
    )
    if (season.kind === "failure" && season.failureKind !== "permanent") {
      return season
    }
    const episode =
      season.kind === "success"
        ? season.value.episodes?.find(
            ({ episode_number }) => episode_number === episodeNumber
          )
        : undefined
    const metadata = episode && toMediaMetadata(episode, "episode", providerId)
    return metadata
      ? { kind: "success", value: metadata }
      : alternativeEpisodeDetails(request)
  }

  const getTvdbEpisodeOrder = async (
    providerId: number
  ): Promise<TmdbAdapterResult<TvdbEpisodeOrder | undefined>> => {
    const groupList = await getEpisodeGroupList(providerId)
    if (groupList.kind !== "success") {
      return groupList
    }
    const tvdbOrderGroup = (groupList.value.results ?? []).find(
      (group) =>
        group.id &&
        group.type === TMDB_TVDB_ORDER_GROUP_TYPE &&
        normalizeEpisodeGroupName(group.name)?.includes("tvdb")
    )
    if (!tvdbOrderGroup?.id) {
      return { kind: "success", value: undefined }
    }
    const episodeGroups = await getEpisodeGroup(tvdbOrderGroup.id)
    if (episodeGroups.kind !== "success") {
      return episodeGroups
    }
    return {
      kind: "success",
      value: (episodeGroups.value.groups ?? []).flatMap((group) =>
        isInteger(group.order)
          ? [
              {
                order: group.order,
                name: group.name ?? undefined,
                episodes: (group.episodes ?? []).flatMap((episode) =>
                  isInteger(episode.order) &&
                  isInteger(episode.season_number) &&
                  isInteger(episode.episode_number)
                    ? [
                        {
                          order: episode.order,
                          seasonNumber: episode.season_number,
                          episodeNumber: episode.episode_number,
                        },
                      ]
                    : []
                ),
              },
            ]
          : []
      ),
    }
  }

  return {
    searchMovie: (title, year) => search("movie", title, year),
    searchTv: (title, year) => search("tv", title, year),
    searchCollection: (query) => search("collection", query),
    getCollection: async (providerId) => {
      const response = await getCollectionPayload(`/collection/${providerId}`)
      if (response.kind !== "success") {
        return response
      }
      const collection = toCollection(response.value, providerId)
      return collection
        ? { kind: "success", value: collection }
        : {
            kind: "failure",
            failureKind: "permanent",
            message: "TMDB returned incomplete collection",
          }
    },
    getMovieAlternativeTitles: async (providerId) => {
      const response = await requestJson(
        `/movie/${providerId}/alternative_titles`,
        movieAlternativeTitlesSchema
      )
      return response.kind === "success"
        ? {
            kind: "success",
            value: (response.value.titles ?? []).flatMap(({ title }) =>
              title === null || title === undefined ? [] : [{ title }]
            ),
          }
        : response
    },
    getMovieDetails: (providerId) =>
      details(
        `/movie/${providerId}?append_to_response=release_dates,keywords`,
        "movie",
        providerId
      ),
    getTvDetails: (providerId) =>
      details(`/tv/${providerId}`, "tv", providerId),
    getTvSeasonDetails: async (providerId, seasonNumber) =>
      toDetailsResult(
        await getTvSeasonPayload(`/tv/${providerId}/season/${seasonNumber}`),
        "season",
        providerId
      ),
    getTvSeasonList: async (providerId) => {
      const response = await getShow(providerId)
      if (response.kind !== "success") {
        return response
      }
      const seasons = (response.value.seasons ?? []).flatMap((season) => {
        const seasonNumber = season.season_number
        const name = season.name?.trim()
        return seasonNumber !== undefined && seasonNumber >= 0 && name
          ? [{ seasonNumber, name }]
          : []
      })
      return { kind: "success", value: seasons }
    },
    getTvSeasonEpisodes: async (providerId, seasonNumber) => {
      const response = await getTvSeasonPayload(
        `/tv/${providerId}/season/${seasonNumber}`
      )
      if (response.kind !== "success") {
        return response
      }
      return {
        kind: "success",
        value: {
          posterPath: response.value.poster_path ?? undefined,
          episodes: (response.value.episodes ?? []).flatMap((episode) => {
            const title = episode.name?.trim()
            return title &&
              isInteger(episode.episode_number) &&
              episode.episode_number > 0
              ? [
                  {
                    seasonNumber,
                    episodeNumber: episode.episode_number,
                    title,
                    stillPath: episode.still_path ?? undefined,
                  },
                ]
              : []
          }),
        },
      }
    },
    getTvEpisodeDetails: episodeDetails,
    getTvdbEpisodeOrder,
  }
}
