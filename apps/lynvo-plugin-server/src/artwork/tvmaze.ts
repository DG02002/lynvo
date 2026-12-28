import {
  list,
  nullable,
  numeric,
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

import { normalizeMediaTitle } from "./media-title"
import type { ArtworkReader } from "./reader"

const DAY_MS = 86_400_000
const AIR_DATE_TOLERANCE_MS = 3 * DAY_MS
const MAX_RELATED_SHOWS = 2
const IMAGE_HOST = "static.tvmaze.com"

const showSchema = struct({
  id: numeric,
  name: text,
  premiered: optional(nullable(text)),
  ended: optional(nullable(text)),
})

const episodeSchema = struct({
  name: optional(nullable(text)),
  season: optional(nullable(numeric)),
  number: optional(nullable(numeric)),
  airdate: optional(nullable(text)),
  image: optional(
    nullable(
      struct({
        medium: optional(nullable(text)),
        original: optional(nullable(text)),
      })
    )
  ),
})

const tmdbShowSchema = struct({
  name: optional(nullable(text)),
  external_ids: optional(
    struct({
      tvdb_id: optional(nullable(numeric)),
      imdb_id: optional(nullable(text)),
    })
  ),
})

const tmdbSeasonSchema = struct({
  episodes: optional(
    list(
      struct({
        name: optional(nullable(text)),
        episode_number: optional(numeric),
        air_date: optional(nullable(text)),
      })
    )
  ),
})

type TvMazeEpisode = typeof episodeSchema.Type
type TvMazeShow = typeof showSchema.Type

interface EpisodeIdentity {
  readonly seasonNumber: number
  readonly episodeNumber: number
  readonly title?: string
  readonly airDate?: string
}

const isSameDate = (left?: string | null, right?: string | null): boolean => {
  const difference = Math.abs(Date.parse(left ?? "") - Date.parse(right ?? ""))
  return difference <= AIR_DATE_TOLERANCE_MS
}

const isSameTitle = (left?: string | null, right?: string | null): boolean => {
  const title = normalizeMediaTitle(left ?? "")
  return title !== "" && title === normalizeMediaTitle(right ?? "")
}

const matchTvMazeEpisode = (
  episodes: ReadonlyArray<TvMazeEpisode>,
  wanted: EpisodeIdentity,
  isRelatedShow = false
): TvMazeEpisode | undefined => {
  const aligned = episodes.filter(
    (episode) =>
      isSameDate(episode.airdate, wanted.airDate) &&
      isSameTitle(episode.name, wanted.title)
  )
  if (aligned.length === 1 || isRelatedShow) {
    return aligned.length === 1 ? aligned[0] : undefined
  }
  return episodes.find(
    (episode) =>
      episode.season === wanted.seasonNumber &&
      episode.number === wanted.episodeNumber &&
      (isSameDate(episode.airdate, wanted.airDate) ||
        isSameTitle(episode.name, wanted.title))
  )
}

const readImage = (episode: TvMazeEpisode | undefined): string | undefined => {
  const url = URL.parse(
    episode?.image?.original ?? episode?.image?.medium ?? ""
  )
  return url?.hostname === IMAGE_HOST
    ? `https://${IMAGE_HOST}${url.pathname}`
    : undefined
}

const isAiringDuring = (show: TvMazeShow, airDate?: string): boolean => {
  const aired = Date.parse(airDate ?? "")
  const premiered = Date.parse(show.premiered ?? "")
  const ended = show.ended ? Date.parse(show.ended) : Number.POSITIVE_INFINITY
  return (
    aired >= premiered - AIR_DATE_TOLERANCE_MS &&
    aired <= ended + AIR_DATE_TOLERANCE_MS
  )
}

const readEpisodes = async (
  read: ArtworkReader,
  showId: number
): Promise<ReadonlyArray<TvMazeEpisode>> => {
  const response = await read(
    `/tvmaze/shows/${showId}/episodes`,
    list(episodeSchema)
  )
  return response.kind === "success" ? response.value : []
}

const findPrimaryShow = async (
  read: ArtworkReader,
  ids: { readonly tvdb?: number | null; readonly imdb?: string | null }
): Promise<TvMazeShow | undefined> => {
  if (ids.tvdb) {
    const found = await read(
      `/tvmaze/lookup/shows?thetvdb=${ids.tvdb}`,
      showSchema
    )
    if (found.kind === "success") {
      return found.value
    }
  }
  if (!ids.imdb) {
    return undefined
  }
  const found = await read(
    `/tvmaze/lookup/shows?imdb=${encodeURIComponent(ids.imdb)}`,
    showSchema
  )
  return found.kind === "success" ? found.value : undefined
}

const findRelatedShows = async (
  read: ArtworkReader,
  {
    title,
    airDate,
    excludedId,
  }: {
    readonly title: string
    readonly airDate: string
    readonly excludedId: number | undefined
  }
): Promise<ReadonlyArray<TvMazeShow>> => {
  const found = await read(
    `/tvmaze/search/shows?q=${encodeURIComponent(title)}`,
    list(struct({ show: showSchema }))
  )
  if (found.kind !== "success") {
    return []
  }
  const prefix = normalizeMediaTitle(title)
  return found.value
    .map(({ show }) => show)
    .filter(
      (show) =>
        show.id !== excludedId &&
        normalizeMediaTitle(show.name).startsWith(prefix) &&
        isAiringDuring(show, airDate)
    )
    .slice(0, MAX_RELATED_SHOWS)
}

export const findTvMazeStill = async (
  read: ArtworkReader,
  wanted: {
    readonly showId: number
    readonly seasonNumber: number
    readonly episodeNumber: number
  }
): Promise<string | undefined> => {
  const [show, season] = await Promise.all([
    read(`/tmdb/tv/${wanted.showId}`, tmdbShowSchema),
    read(
      `/tmdb/tv/${wanted.showId}/season/${wanted.seasonNumber}`,
      tmdbSeasonSchema
    ),
  ])
  if (show.kind !== "success" || season.kind !== "success") {
    return undefined
  }
  const episode = season.value.episodes?.find(
    ({ episode_number }) => episode_number === wanted.episodeNumber
  )
  if (!episode) {
    return undefined
  }
  const identity: EpisodeIdentity = {
    seasonNumber: wanted.seasonNumber,
    episodeNumber: wanted.episodeNumber,
    title: episode.name ?? undefined,
    airDate: episode.air_date ?? undefined,
  }
  const primary = await findPrimaryShow(read, {
    tvdb: show.value.external_ids?.tvdb_id,
    imdb: show.value.external_ids?.imdb_id,
  })
  const image = primary
    ? readImage(
        matchTvMazeEpisode(await readEpisodes(read, primary.id), identity)
      )
    : undefined
  if (image || !identity.airDate || !identity.title || !show.value.name) {
    return image
  }
  const related = await findRelatedShows(read, {
    title: show.value.name,
    airDate: identity.airDate,
    excludedId: primary?.id,
  })
  const images = await Promise.all(
    related.map(async ({ id }) =>
      readImage(
        matchTvMazeEpisode(await readEpisodes(read, id), identity, true)
      )
    )
  )
  return images.find((candidate) => candidate !== undefined)
}
