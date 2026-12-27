import { exports } from "cloudflare:workers"
import {
  assert,
  property,
  asyncProperty,
  array,
  boolean,
  integer,
  string,
} from "fast-check"
import { expect, it, vi } from "vitest"

import {
  BHADOO_REVERSE_ENVELOPE_PREFIX_CHARACTER_COUNT,
  BHADOO_REVERSE_ENVELOPE_SUFFIX_CHARACTER_COUNT,
  EXTRACTION_NODE_LIMIT,
  GLOBAL_DAILY_OPERATION_LIMIT,
} from "../src/constants"
import { decodeBhadooReverseEnvelope } from "../src/sources/bhadoo-google-drive-index"
import { parseContentDispositionFilename } from "../src/sources/media-metadata"
import { paginateUpstream } from "../src/sources/pagination"

it("decodes RFC 5987 filenames and reverse envelopes without changing Unicode", () => {
  return assert(
    property(string({ unit: "grapheme", minLength: 1 }), (name) => {
      expect(
        parseContentDispositionFilename(
          "attachment; filename*=UTF-8''" + encodeURIComponent(name)
        )
      ).toBe(name)
      const page = { nextPageToken: name, curPageIndex: 1 }
      const base64 = new TextEncoder().encode(JSON.stringify(page)).toBase64()
      const payload =
        "p".repeat(BHADOO_REVERSE_ENVELOPE_PREFIX_CHARACTER_COUNT) +
        base64 +
        "s".repeat(BHADOO_REVERSE_ENVELOPE_SUFFIX_CHARACTER_COUNT)
      expect(
        decodeBhadooReverseEnvelope(payload.split("").toReversed().join(""))
      ).toEqual(page)
    })
  )
})

it("stops at the file limit and at continuation cycles without losing files", async () => {
  await assert(
    asyncProperty(
      integer({ min: 1, max: 2 * EXTRACTION_NODE_LIMIT }),
      string({ minLength: 1 }),
      async (count, token) => {
        const fetchPage = vi.fn(async () => ({
          value: Array.from({ length: count }, () => 1),
          nextToken: token,
        }))
        const { nodes, isIncomplete } = await paginateUpstream(
          fetchPage,
          (page) => page,
          { sourceName: "fixture", initialToken: token }
        )
        expect(isIncomplete).toBe(true)
        expect(nodes).toHaveLength(count)
        expect(fetchPage).toHaveBeenCalledOnce()
      }
    ),
    { numRuns: 25 }
  )
})

it("conserves quota across outstanding, consumed and released reservations", async () => {
  await assert(
    asyncProperty(
      array(boolean(), { minLength: 1, maxLength: 12 }),
      async (outcomes) => {
        const stub = exports.LynvoPluginServerUsageLimiter.getByName(
          crypto.randomUUID()
        )
        const reservations = await Promise.all(
          outcomes.map(() => stub.reserve())
        )
        let used = reservations.length
        for (const [index, entry] of reservations.entries()) {
          expect((await stub.usage()).metrics[0].used).toBe(used)
          if (!entry.reservationId) {
            throw new Error("Expected reservation")
          }
          await stub.settle(entry.reservationId, outcomes[index])
          if (!outcomes[index]) {
            used -= 1
          }
        }
        expect((await stub.usage()).metrics[0].used).toBe(
          outcomes.filter(Boolean).length
        )
        expect(used).toBeLessThanOrEqual(GLOBAL_DAILY_OPERATION_LIMIT)
      }
    ),
    { numRuns: 10 }
  )
})
