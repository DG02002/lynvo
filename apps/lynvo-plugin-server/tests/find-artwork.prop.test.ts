import type { JsonValue } from "@dg02002/lynvo-plugin-server-protocol"
import {
  array,
  assert,
  asyncProperty,
  constantFrom,
  integer,
  nat,
  property,
  record,
  string,
} from "fast-check"
import { expect, it } from "vitest"

import type {
  MediaArtworkRequest,
  MediaArtworkResult,
} from "../src/artwork/contracts"
import { findArtwork, READS_PER_TITLE } from "../src/artwork/find-artwork"
import { normalizeMediaTitle } from "../src/artwork/media-title"
import { createArtworkReader } from "../src/artwork/reader"
import type { KeptResults } from "../src/artwork/reader"
import lookupFixtures from "./fixtures/artwork-lookup.jsonl?raw"

const anyText = string({ unit: "binary", maxLength: 80 })
const HOUR_MS = 60 * 60 * 1000

interface LookupFixture {
  readonly name: string
  readonly requests: Array<MediaArtworkRequest>
  readonly reads: Readonly<Record<string, JsonValue>>
  readonly results: Array<MediaArtworkResult>
}

const lookups = lookupFixtures
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line) as LookupFixture)

const toPlainJson = (value: unknown): JsonValue => {
  const text = JSON.stringify(value)
  return JSON.parse(text) as JsonValue
}

const fakeCache = (
  answer: (path: string, count: number) => JsonValue | undefined
) => {
  const paths: Array<string> = []
  const readPath = async (input: RequestInfo | URL): Promise<Response> => {
    const { pathname, search } = new URL(new Request(input).url)
    paths.push(pathname + search)
    const body = answer(pathname + search, paths.length) ?? 404
    return typeof body === "number"
      ? new Response(null, { status: body })
      : Response.json(body)
  }
  return { paths, cache: { fetch: readPath } }
}

it("normalizes a title once and for all, with or without apostrophes", async () => {
  await assert(
    property(anyText, (title) => {
      const normalized = normalizeMediaTitle(title)
      expect(normalizeMediaTitle(normalized)).toBe(normalized)
      expect(normalizeMediaTitle(title.replaceAll(/['’]/g, ""))).toBe(
        normalized
      )
    })
  )
})

it.each(lookups)("$name", async ({ requests, reads, results }) => {
  const { cache } = fakeCache((path) => reads[path])
  const read = createArtworkReader(cache)
  expect(
    toPlainJson(
      await Promise.all(requests.map((request) => findArtwork(read, request)))
    )
  ).toEqual(results)
})

it("spends at most 20 reads on a title, whatever the provider answers", async () => {
  await assert(
    asyncProperty(
      constantFrom(...lookups),
      array(
        record({ at: nat({ max: 20 }), status: constantFrom(404, 429, 500) })
      ),
      async ({ requests, reads }, faults) => {
        const [request] = requests
        if (!request) {
          return
        }
        const { cache, paths } = fakeCache(
          (path, count) =>
            faults.find(({ at }) => at === count)?.status ?? reads[path]
        )
        await findArtwork(createArtworkReader(cache), request)
        expect(paths.length).toBeLessThanOrEqual(READS_PER_TITLE)
      }
    )
  )
})

it("reads a known show and its season once, however many episodes are asked for", async () => {
  await assert(
    asyncProperty(integer({ min: 1, max: 60 }), async (episodeCount) => {
      const episodes = Array.from({ length: episodeCount }, (_, index) => ({
        name: `Chapter ${index + 1}`,
        episode_number: index + 1,
        still_path: `/${index + 1}.jpg`,
      }))
      const { cache, paths } = fakeCache((path): JsonValue =>
        path.includes("/season/") ? { episodes } : { id: 7, name: "Long Show" }
      )
      const read = createArtworkReader(cache)
      const results = await Promise.all(
        episodes.map(({ episode_number: episodeNumber }) =>
          findArtwork(read, {
            mediaKind: "tv",
            title: "Long Show",
            seasonNumber: 1,
            episodeNumber,
            knownShowId: 7,
          })
        )
      )
      expect(results.map(({ stillPath }) => stillPath)).toEqual(
        episodes.map(({ still_path: stillPath }) => stillPath)
      )
      expect(paths.toSorted()).toEqual(["/tmdb/tv/7", "/tmdb/tv/7/season/1"])
    })
  )
})

it("asks again after a temporary failure but keeps a found title", async () => {
  await assert(
    asyncProperty(constantFrom(500, 502, 503, 408, 429), async (status) => {
      let now = 0
      let isDown = true
      const { cache, paths } = fakeCache((path): JsonValue => {
        if (isDown) {
          return status
        }
        return path.startsWith("/tmdb/search")
          ? { results: [{ id: 1, title: "Heat", poster_path: "/heat.jpg" }] }
          : { id: 1, title: "Heat", poster_path: "/heat.jpg" }
      })
      const kept: KeptResults = new Map()
      const read: ReturnType<typeof createArtworkReader> = (path, schema) =>
        createArtworkReader(cache, kept, () => now)(path, schema)
      const request = { title: "Heat" }
      expect(await findArtwork(read, request)).toEqual({ failed: true })
      isDown = false
      now += 10_000
      expect(await findArtwork(read, request)).toMatchObject({
        posterPath: "/heat.jpg",
      })
      const readsBefore = paths.length
      now += HOUR_MS / 2
      await findArtwork(read, request)
      expect(paths).toHaveLength(readsBefore)
    })
  )
})
