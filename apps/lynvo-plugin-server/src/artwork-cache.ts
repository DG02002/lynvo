import { readBoundedResponseJson } from "@dg02002/lynvo-plugin-server-protocol"
import type {
  JsonValue,
  JsonObject,
} from "@dg02002/lynvo-plugin-server-protocol"
import { WorkerEntrypoint } from "cloudflare:workers"

const tmdbPath =
  /^\/tmdb\/(?:search\/(?:movie|tv|multi|collection)|collection\/\d+|tv\/episode_group\/[\da-f]+|(?:movie|tv)\/\d+(?:\/(?:alternative_titles|episode_groups|content_ratings|external_ids|release_dates|season\/\d+(?:\/episode\/\d+)?))?)$/
const mazePath =
  /^\/tvmaze\/(?:lookup\/shows|search\/shows|shows\/\d+(?:\/episodes)?)$/
const details = new Set(
  "id title original_title original_name name overview release_date first_air_date poster_path backdrop_path still_path season_number episode_number genres origin_country production_countries content_ratings release_dates episode_groups external_ids seasons belongs_to_collection".split(
    " "
  )
)
const episode = new Set(
  "id name episode_number season_number air_date still_path order".split(" ")
)
const object = (value: JsonValue): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value)
const select = (value: JsonObject, keys: Set<string>) =>
  Object.fromEntries(Object.entries(value).filter(([key]) => keys.has(key)))
const trimDetailsBody = (value: JsonObject) => {
  const body = select(value, details)
  if (Array.isArray(value.seasons)) {
    body.seasons = value.seasons
      .filter(object)
      .map(({ name, season_number }) => ({ name, season_number }))
  }
  if (object(value.external_ids)) {
    const { imdb_id, tvdb_id } = value.external_ids
    body.external_ids = { imdb_id: imdb_id ?? null, tvdb_id: tvdb_id ?? null }
  }
  return body
}
const trimSeasonBody = (value: JsonObject) => ({
  ...select(value, details),
  episodes: Array.isArray(value.episodes)
    ? value.episodes.filter(object).map((item) => select(item, episode))
    : [],
})

const failure = (status: number, retry?: string | null) => {
  const headers = new Headers({ "cache-control": "no-store" })
  if (retry) {
    headers.set("retry-after", retry)
  }
  return new Response(null, { status, headers })
}

const requestProvider = async (url: URL, token: string) => {
  const maze = mazePath.test(url.pathname)
  const base = maze ? "https://api.tvmaze.com" : "https://api.themoviedb.org/3"
  const path = url.pathname.slice(maze ? 7 : 5)
  const target = new URL(base + path + url.search)
  if (!maze && /^\/tv\/\d+$/.test(path)) {
    target.searchParams.set(
      "append_to_response",
      "content_ratings,episode_groups,external_ids"
    )
  }
  const signal = AbortSignal.timeout(8000)
  const headers = new Headers()
  if (!maze) {
    headers.set("Authorization", "Bearer " + token)
  }
  const response = await fetch(target, { headers, redirect: "manual", signal })
  if (
    maze &&
    path === "/lookup/shows" &&
    [301, 302].includes(response.status)
  ) {
    const location = response.headers.get("location")
    await response.body?.cancel()
    if (
      !location ||
      !/^https:\/\/api\.tvmaze\.com\/shows\/\d+$/.test(location)
    ) {
      return failure(502)
    }
    return fetch(location, { redirect: "manual", signal })
  }
  return response
}

export const fetchArtwork = async (url: URL, token: string) => {
  if (!tmdbPath.test(url.pathname) && !mazePath.test(url.pathname)) {
    return failure(404)
  }
  try {
    const upstream = await requestProvider(url, token)
    if (!upstream.ok) {
      await upstream.body?.cancel()
      return failure(
        upstream.status >= 400 ? upstream.status : 502,
        upstream.headers.get("retry-after")
      )
    }
    let body = await readBoundedResponseJson(upstream, {
      maximumResponseBytes: 5 * 1024 * 1024,
    })
    if (object(body) && /^\/tmdb\/(movie|tv)\/\d+$/.test(url.pathname)) {
      body = trimDetailsBody(body)
    } else if (object(body) && /\/season\/\d+$/.test(url.pathname)) {
      body = trimSeasonBody(body)
    }
    return Response.json(body, {
      headers: {
        "cache-control":
          "public, max-age=86400, stale-while-revalidate=900, stale-if-error=86400",
      },
    })
  } catch {
    return failure(502)
  }
}

export class ArtworkCache extends WorkerEntrypoint<{
  TMDB_API_READ_ACCESS_TOKEN: string
}> {
  override async fetch(request: Request) {
    if (request.method !== "GET") {
      return failure(405)
    }
    const url = new URL(request.url)
    url.searchParams.sort()
    const key = "https://artwork.internal" + url.pathname + url.search
    const cache = await caches.open("artwork-v1")
    const cached = await cache.match(key)
    if (cached) {
      return cached
    }
    const result = await fetchArtwork(url, this.env.TMDB_API_READ_ACCESS_TOKEN)
    if (result.ok) {
      this.ctx.waitUntil(cache.put(key, result.clone()))
    }
    return result
  }
}
