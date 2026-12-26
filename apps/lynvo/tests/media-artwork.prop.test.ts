import type { JsonValue } from "@dg02002/lynvo-plugin-server-protocol"
import {
  array,
  assert,
  asyncProperty,
  constantFrom,
  nat,
  property,
  record,
  string,
} from "fast-check"
import { expect, it } from "vitest"
import type {
  MediaArtworkRequest,
  MediaArtworkResult,
} from "~shared/api-contracts"
import { parseMediaFilename } from "~shared/media-filename-parser"
import { normalizeMediaTitle } from "~shared/media-title"

import { createLinkMetadata } from "~/features/links/link-metadata-normalization"
import { getGalleryGroups } from "~/features/links/media-artwork/gallery-grouping"

import { findArtwork, READS_PER_TITLE } from "../workers/artwork"
import { createArtworkReader } from "../workers/artwork/reader"
import { readFixtures, toPlainJson } from "./support/fixtures"

const anyText = string({ unit: "binary", maxLength: 80 })
const metadata = createLinkMetadata({ meta: {} })
const HOUR_MS = 60 * 60 * 1000

interface LookupFixture {
  readonly name: string
  readonly requests: Array<MediaArtworkRequest>
  readonly reads: Readonly<Record<string, JsonValue>>
  readonly results: Array<MediaArtworkResult>
}

const lookups = readFixtures<LookupFixture>("artwork-lookup")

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

it("reads any filename without throwing", async () => {
  const pieces = constantFrom(
    "S01E02",
    "2024",
    "1080p",
    "[Group]",
    "Season 3",
    "- 12",
    ".",
    "(",
    ".mkv",
    "’"
  )
  await assert(
    property(anyText, array(pieces), anyText, (start, middle, end) => {
      const filename = `${start}${middle.join(" ")}${end}`
      parseMediaFilename(filename)
      const groups = getGalleryGroups([
        {
          kind: "saved" as const,
          id: "1",
          url: "https://a.example",
          title: filename,
          timestamp: 1,
          metadata,
        },
      ])
      expect(groups).toHaveLength(1)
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
      const read = createArtworkReader(cache, () => now)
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
