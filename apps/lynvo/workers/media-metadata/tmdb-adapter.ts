import {
  readBoundedResponseJson,
  runWithRetries,
  sleep,
} from "@dg02002/lynvo-plugin-server-protocol"
import { Result, Schema } from "effect"

import {
  createOutboundHttpTransport,
  OutboundHttpError,
} from "../../app/lib/outbound-http"
import { parseRetryAfterMs } from "../../shared/retry"
import {
  MEDIA_METADATA_REQUEST_ATTEMPTS,
  MEDIA_METADATA_REQUEST_RETRY_DELAY_MS,
  MEDIA_METADATA_REQUEST_TIMEOUT_MS,
} from "../constants"

const TMDB_API_BASE_URL = "https://api.themoviedb.org/3"
const TMDB_ATTRIBUTION = "TMDB"
const TMDB_MAXIMUM_RESPONSE_BYTES = 1024 * 1024
const TMDB_MAXIMUM_SEASON_RESPONSE_BYTES = 5 * 1024 * 1024
const TMDB_SEASONS_GROUP_TYPE = 6
// Release numbering follows TheTVDB, which TMDB publishes as a type 1 episode
// group named after it when a show's TMDB seasons are arranged differently.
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

interface TvSeasonListPayload {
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
  readonly genres?: ReadonlyArray<string>
  readonly contentRating?: string
  readonly seasonNumber?: number
  readonly episodeNumber?: number
  readonly attribution: "TMDB"
}

interface TmdbAdapterFailure {
  readonly kind: "failure"
  readonly failureKind: "rate-limited" | "retryable" | "permanent"
  readonly message: string
  readonly retryAt?: number
}

export interface TmdbAdapterDependencies {
  readonly fetch: (
    input: RequestInfo | URL,
    init?: RequestInit
  ) => Promise<Response>
  readonly token?: string
  readonly now?: () => number
  readonly timeoutMs?: number
  readonly sleep?: (delayMs: number) => Promise<void>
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

export type TmdbAdapterResult<Value> =
  | {
      readonly kind: "success"
      readonly value: Value
    }
  | {
      readonly kind: "disabled"
      readonly message: string
    }
  | TmdbAdapterFailure

const createBatchRequest = <Value>(
  load: (key: string) => Promise<TmdbAdapterResult<Value>>
) => {
  const requests = new Map<string, Promise<TmdbAdapterResult<Value>>>()
  return (key: string): Promise<TmdbAdapterResult<Value>> => {
    const existing = requests.get(key)
    if (existing) {
      return existing
    }
    const request = (async () => {
      try {
        const result = await load(key)
        if (result.kind !== "success") {
          requests.delete(key)
        }
        return result
      } catch (error) {
        requests.delete(key)
        throw error
      }
    })()
    requests.set(key, request)
    return request
  }
}

const searchPayloadSchema = Schema.Struct({
  results: Schema.optional(
    Schema.Array(
      Schema.Struct({
        id: Schema.optional(Schema.Number),
        title: Schema.optional(Schema.String),
        name: Schema.optional(Schema.String),
        original_title: Schema.optional(Schema.String),
        original_name: Schema.optional(Schema.String),
        release_date: Schema.optional(Schema.String),
        first_air_date: Schema.optional(Schema.String),
        poster_path: Schema.optional(Schema.NullOr(Schema.String)),
        overview: Schema.optional(Schema.String),
      })
    )
  ),
})

const movieAlternativeTitlesSchema = Schema.Struct({
  titles: Schema.optional(
    Schema.NullOr(
      Schema.Array(
        Schema.Struct({ title: Schema.optional(Schema.NullOr(Schema.String)) })
      )
    )
  ),
})

const collectionPayloadSchema = Schema.Struct({
  id: Schema.optional(Schema.Number),
  name: Schema.optional(Schema.NullOr(Schema.String)),
  poster_path: Schema.optional(Schema.NullOr(Schema.String)),
  parts: Schema.optional(
    Schema.NullOr(
      Schema.Array(
        Schema.Struct({
          title: Schema.optional(Schema.NullOr(Schema.String)),
          original_title: Schema.optional(Schema.NullOr(Schema.String)),
          release_date: Schema.optional(Schema.NullOr(Schema.String)),
        })
      )
    )
  ),
})

const detailsPayloadSchema = Schema.Struct({
  id: Schema.optional(Schema.Number),
  title: Schema.optional(Schema.NullOr(Schema.String)),
  name: Schema.optional(Schema.NullOr(Schema.String)),
  overview: Schema.optional(Schema.NullOr(Schema.String)),
  release_date: Schema.optional(Schema.NullOr(Schema.String)),
  first_air_date: Schema.optional(Schema.NullOr(Schema.String)),
  poster_path: Schema.optional(Schema.NullOr(Schema.String)),
  backdrop_path: Schema.optional(Schema.NullOr(Schema.String)),
  still_path: Schema.optional(Schema.NullOr(Schema.String)),
  season_number: Schema.optional(Schema.Number),
  episode_number: Schema.optional(Schema.Number),
  episodes: Schema.optional(
    Schema.Array(
      Schema.Struct({
        name: Schema.optional(Schema.NullOr(Schema.String)),
        episode_number: Schema.optional(Schema.Number),
        still_path: Schema.optional(Schema.NullOr(Schema.String)),
      })
    )
  ),
  genres: Schema.optional(
    Schema.Array(
      Schema.Struct({
        name: Schema.optional(Schema.NullOr(Schema.String)),
      })
    )
  ),
  origin_country: Schema.optional(
    Schema.NullOr(Schema.Array(Schema.NullOr(Schema.String)))
  ),
  production_countries: Schema.optional(
    Schema.NullOr(
      Schema.Array(
        Schema.Struct({
          iso_3166_1: Schema.optional(Schema.NullOr(Schema.String)),
        })
      )
    )
  ),
  content_ratings: Schema.optional(
    Schema.Struct({
      results: Schema.optional(
        Schema.NullOr(
          Schema.Array(
            Schema.Struct({
              iso_3166_1: Schema.optional(Schema.NullOr(Schema.String)),
              rating: Schema.optional(Schema.NullOr(Schema.String)),
            })
          )
        )
      ),
    })
  ),
  release_dates: Schema.optional(
    Schema.Struct({
      results: Schema.optional(
        Schema.NullOr(
          Schema.Array(
            Schema.Struct({
              iso_3166_1: Schema.optional(Schema.NullOr(Schema.String)),
              release_dates: Schema.optional(
                Schema.NullOr(
                  Schema.Array(
                    Schema.Struct({
                      certification: Schema.optional(
                        Schema.NullOr(Schema.String)
                      ),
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
})

const tvSeasonListPayloadSchema = Schema.Struct({
  id: Schema.optional(Schema.Number),
  seasons: Schema.optional(
    Schema.Array(
      Schema.Struct({
        season_number: Schema.optional(Schema.Number),
        name: Schema.optional(Schema.NullOr(Schema.String)),
      })
    )
  ),
})

const episodeGroupListPayloadSchema = Schema.Struct({
  results: Schema.optional(
    Schema.Array(
      Schema.Struct({
        id: Schema.optional(Schema.String),
        name: Schema.optional(Schema.NullOr(Schema.String)),
        type: Schema.optional(Schema.Number),
      })
    )
  ),
})

const episodeGroupPayloadSchema = Schema.Struct({
  groups: Schema.optional(
    Schema.Array(
      Schema.Struct({
        name: Schema.optional(Schema.NullOr(Schema.String)),
        order: Schema.optional(Schema.Number),
        episodes: Schema.optional(
          Schema.Array(
            Schema.Struct({
              ...detailsPayloadSchema.fields,
              order: Schema.optional(Schema.Number),
            })
          )
        ),
      })
    )
  ),
})

const errorPayloadSchema = Schema.Struct({
  status_message: Schema.optional(Schema.String),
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

// Episode group names are matched by words, so "TVDB Order" and "tvdb-order"
// compare equal, and compatibility forms such as full-width letters fold.
const normalizeEpisodeGroupName = (
  name: string | null | undefined
): string | undefined =>
  name
    ?.normalize("NFKC")
    .toLocaleLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim()

const getErrorMessage = async (response: Response): Promise<string> => {
  const payload = await readBoundedResponseJson(response, {
    maximumResponseBytes: TMDB_MAXIMUM_RESPONSE_BYTES,
  }).catch(() => null)
  const parsed = Schema.decodeUnknownResult(errorPayloadSchema)(payload)
  return Result.isSuccess(parsed) && parsed.success.status_message
    ? parsed.success.status_message
    : `TMDB request failed with status ${response.status}`
}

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

// A work's own certification reads most native ("A" on an Indian title,
// "TV-MA" on a US one); the US rating is the common fallback, then any
// region's, so an empty result only happens when nobody certified the work.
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
  if (ratingsByRegion.size === 0) {
    return undefined
  }
  return (
    (preferredRegion !== undefined
      ? ratingsByRegion.get(preferredRegion)
      : undefined) ??
    ratingsByRegion.get("US") ??
    ratingsByRegion.values().next().value
  )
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
  const genres = (payload.genres ?? [])
    .map((genre) => genre.name?.trim())
    .filter((name): name is string => Boolean(name))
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

const createDisabledResult = <Value>(): TmdbAdapterResult<Value> => ({
  kind: "disabled",
  message: "TMDB metadata is disabled",
})

const isPermanentTmdbFailure = (cause: unknown): boolean =>
  cause instanceof OutboundHttpError && cause.code === "RESPONSE_TOO_LARGE"

export const createTmdbAdapter = (
  dependencies: TmdbAdapterDependencies
): TmdbAdapter => {
  const now = dependencies.now ?? Date.now
  const timeoutMs = dependencies.timeoutMs ?? MEDIA_METADATA_REQUEST_TIMEOUT_MS
  const token = dependencies.token?.trim()
  const sleepForRequest = dependencies.sleep ?? sleep
  const outboundHttp = createOutboundHttpTransport({
    fetch: dependencies.fetch,
  })

  const fetchWithRetries = (
    path: string,
    maximumResponseBytes = TMDB_MAXIMUM_RESPONSE_BYTES
  ): Promise<Response> =>
    runWithRetries(
      () =>
        outboundHttp.fetch(`${TMDB_API_BASE_URL}${path}`, {
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
            "User-Agent": "Lynvo/1.0",
          },
          timeoutMs,
          maximumResponseBytes,
        }),
      {
        maxRetries: MEDIA_METADATA_REQUEST_ATTEMPTS - 1,
        decide: (outcome) => {
          if (outcome._tag === "success") {
            return { retry: false }
          }
          if (isPermanentTmdbFailure(outcome.cause)) {
            return { retry: false }
          }
          return {
            retry: true,
            delayMs: MEDIA_METADATA_REQUEST_RETRY_DELAY_MS,
          }
        },
        sleep: sleepForRequest,
      }
    )

  const requestJson = async <Value>(
    path: string,
    schema: Schema.Codec<Value>,
    maximumResponseBytes = TMDB_MAXIMUM_RESPONSE_BYTES
  ): Promise<TmdbAdapterResult<Value>> => {
    if (!token) {
      return createDisabledResult()
    }
    let response: Response
    try {
      response = await fetchWithRetries(path, maximumResponseBytes)
    } catch (error) {
      return {
        kind: "failure",
        failureKind: isPermanentTmdbFailure(error) ? "permanent" : "retryable",
        message: error instanceof Error ? error.message : "TMDB request failed",
      }
    }
    if (!response.ok) {
      const message = await getErrorMessage(response)
      if (response.status === 429) {
        const nowMs = now()
        const retryAfterMs = parseRetryAfterMs(
          response.headers.get("Retry-After") ?? undefined,
          nowMs
        )
        return {
          kind: "failure",
          failureKind: "rate-limited",
          message,
          retryAt:
            retryAfterMs === undefined ? undefined : nowMs + retryAfterMs,
        }
      }
      return {
        kind: "failure",
        failureKind:
          response.status >= 500 || response.status === 408
            ? "retryable"
            : "permanent",
        message,
      }
    }
    const payload = await readBoundedResponseJson(response, {
      maximumResponseBytes,
    }).catch(() => null)
    const parsed = Schema.decodeUnknownResult(schema)(payload)
    if (Result.isFailure(parsed)) {
      return {
        kind: "failure",
        failureKind: "permanent",
        message: "TMDB returned an unexpected response",
      }
    }
    return { kind: "success", value: parsed.success }
  }

  const getSearchResponse = createBatchRequest((path) =>
    requestJson<TmdbSearchPayload>(path, searchPayloadSchema)
  )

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

  // One adapter serves an artwork batch, where several episodes can share an
  // order. Keep those responses local to the batch.
  const getEpisodeGroupList = createBatchRequest((providerId) =>
    requestJson<TmdbEpisodeGroupListPayload>(
      `/tv/${providerId}/episode_groups`,
      episodeGroupListPayloadSchema
    )
  )
  const getEpisodeGroup = createBatchRequest((groupId) =>
    requestJson<TmdbEpisodeGroupPayload>(
      `/tv/episode_group/${groupId}`,
      episodeGroupPayloadSchema
    )
  )
  // A batch can hold several episodes of one show, and each may search the
  // same seasons for its title.
  const getTvSeasonListPayload = createBatchRequest((path) =>
    requestJson<TvSeasonListPayload>(path, tvSeasonListPayloadSchema)
  )
  // A collection's parts are read once per batch, however many folders name it.
  const getCollectionPayload = createBatchRequest((path) =>
    requestJson<CollectionPayload>(path, collectionPayloadSchema)
  )
  const getTvSeasonPayload = createBatchRequest((path) =>
    requestJson<TmdbDetailsPayload>(
      path,
      detailsPayloadSchema,
      TMDB_MAXIMUM_SEASON_RESPONSE_BYTES
    )
  )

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
    const groupList = await getEpisodeGroupList(String(providerId))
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
    // Some shows use continuous numbering on TMDB and publish their broadcast
    // seasons as a separate group. Cours can split those seasons differently.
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
    const canonical = await details(
      `/tv/${providerId}/season/${seasonNumber}/episode/${episodeNumber}`,
      "episode",
      providerId
    )
    return canonical.kind === "failure" && canonical.failureKind === "permanent"
      ? alternativeEpisodeDetails(request)
      : canonical
  }

  const getTvdbEpisodeOrder = async (
    providerId: number
  ): Promise<TmdbAdapterResult<TvdbEpisodeOrder | undefined>> => {
    const groupList = await getEpisodeGroupList(String(providerId))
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
    // Work-level details carry the genre list and content certification; TV
    // and movies expose the certification under different endpoints.
    getMovieDetails: (providerId) =>
      details(
        `/movie/${providerId}?append_to_response=release_dates`,
        "movie",
        providerId
      ),
    getTvDetails: (providerId) =>
      details(
        `/tv/${providerId}?append_to_response=content_ratings`,
        "tv",
        providerId
      ),
    getTvSeasonDetails: async (providerId, seasonNumber) =>
      toDetailsResult(
        await getTvSeasonPayload(`/tv/${providerId}/season/${seasonNumber}`),
        "season",
        providerId
      ),
    getTvSeasonList: async (providerId) => {
      const response = await getTvSeasonListPayload(`/tv/${providerId}`)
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
