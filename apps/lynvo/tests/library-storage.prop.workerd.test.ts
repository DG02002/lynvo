import {
  array,
  assert,
  asyncProperty,
  constant,
  constantFrom,
  integer,
  nat,
  oneof,
  option,
  record,
  uniqueArray,
} from "fast-check"
import { expect, it } from "vitest"
import { linkFilesResponseSchema } from "~shared/api-contracts"
import type { ExtractedLink } from "~shared/extracted-link"
import type { LinkOperation } from "~shared/link-operations"

import { applyLinkOperation } from "~/features/links/link-operations"
import { linkMetadataSchema } from "~/features/links/storage-schemas"
import type { LinkMetadata } from "~/features/links/types"
import { createLinksStore } from "~/features/links/use-links/links-store"

import { readMeta } from "../workers/account-schema"
import {
  measureLibraryUsage,
  readLibraryUsage,
} from "../workers/library-storage"
import { LinkStorage, prepareLinkStorage } from "../workers/link-storage"
import { openLibrary } from "./support/library"

const ROOT = "https://files.example/folder"
const FILE_URLS = Array.from(
  { length: 8 },
  (_, index) => `https://files.example/${index}.mkv`
)
const fileIndex = nat({ max: FILE_URLS.length - 1 })

const toFile = (index: number, padding = ""): ExtractedLink => ({
  id: `file-${index}`,
  label: `Film ${index} 🎬${padding}.mkv`,
  type: "file",
  mediaNodeKind: "playable",
  url: FILE_URLS[index],
})

const toFolder = (
  index: number,
  children: Array<ExtractedLink>
): ExtractedLink => ({
  id: `folder-${index}`,
  label: `Folder ${index}`,
  nodeUrl: `https://files.example/folder-${index}`,
  type: "folder",
  mediaNodeKind: "resolvable",
  children,
})

const files = uniqueArray(fileIndex, { maxLength: 6 }).map((indexes) =>
  indexes.map((index) => toFile(index))
)
const tree = record({
  loose: files,
  inside: files,
  folderIndex: option(nat({ max: 3 }), { nil: undefined }),
  padding: constantFrom(...Array<number>(12).fill(0), 499_975, 1_200_001),
}).map(({ loose, inside, folderIndex, padding }) =>
  loose.concat(
    folderIndex === undefined ? [] : [toFolder(folderIndex, inside)],
    padding > 0 ? [toFile(7, "🎬".repeat(padding / 2))] : []
  )
)

const mirrors = files.map((links) => links.slice(0, 2))

const metadata = record({
  extractedLinks: tree,
  opened: uniqueArray(constantFrom(ROOT, ...FILE_URLS)),
  mirrorTargets: array(record({ target: fileIndex, mirrors }), {
    maxLength: 3,
  }),
}).map(({ extractedLinks, opened, mirrorTargets }): LinkMetadata => ({
  schemaVersion: 3,
  source: { pluginId: "index" },
  extraction: { extractedLinks, extractedAt: 5 },
  playback: {
    openedUrls: opened,
    resolvedMirrors: Object.fromEntries(
      mirrorTargets.flatMap(({ target, mirrors: links }) =>
        links.length > 0 ? [[FILE_URLS[target], links]] : []
      )
    ),
  },
}))

const normalize = (value: LinkMetadata) => ({
  source: value.source,
  extraction: value.extraction,
  opened: value.playback.openedUrls.toSorted((a, b) => a.localeCompare(b)),
  mirrors: value.playback.resolvedMirrors ?? {},
})

it("moves saved links to the new storage without losing anything", async () => {
  await assert(
    asyncProperty(array(metadata, { maxLength: 6 }), async (saved) => {
      await openLibrary(({ storage }) => {
        const { sql } = storage
        sql.exec("DELETE FROM account_meta WHERE key = 'storage_revision'")
        for (const table of [
          "links",
          "link_files",
          "link_opened",
          "link_mirrors",
        ]) {
          for (const change of ["added", "changed", "removed"]) {
            sql.exec(`DROP TRIGGER usage_${table}_${change}`)
          }
        }
        sql.exec("ALTER TABLE links DROP COLUMN card_json")
        sql.exec("ALTER TABLE links DROP COLUMN files_version")
        const insert = (id: string, metaJson: string) =>
          sql.exec(
            `INSERT INTO links (id, url, title, meta_json, created_at, updated_at, expires_at)
             VALUES (?, ?, 'Films', ?, 1, 1, 9e15)`,
            id,
            id === "0" ? ROOT : `${ROOT}/${id}`,
            metaJson
          )
        saved.forEach((value, index) =>
          insert(String(index), JSON.stringify(value))
        )
        insert("unreadable", "{broken")

        prepareLinkStorage(storage)
        const version = readMeta(sql, "data_version")
        prepareLinkStorage(storage)
        expect(readMeta(sql, "data_version")).toBe(version)

        const links = new LinkStorage(sql)
        saved.forEach((value, index) => {
          const row = links.read(String(index))
          expect(row && normalize(links.readMetadata(row))).toEqual(
            normalize(value)
          )
          expect(JSON.parse(row?.card_json ?? "")).toMatchObject({
            fileCount: value.extraction.extractedLinks.length,
          })
          expect(
            linkMetadataSchema.decode(JSON.parse(row?.meta_json ?? "")).ok
          ).toBe(true)
        })
        expect(links.read("unreadable")?.meta_json).toBe("{broken")
        expect(readLibraryUsage(sql)).toEqual(measureLibraryUsage(sql))
      })
    }),
    { numRuns: 60 }
  )
})

it("names links saved under their address after the page and looks for their poster again", async () => {
  await openLibrary(({ storage }) => {
    const { sql } = storage
    const url = "https://films.example/dark-series-8713/"
    const insert = (id: string, title: string) =>
      sql.exec(
        `INSERT INTO links (id, url, title, meta_json, card_json, artwork_json, created_at, updated_at, expires_at)
         VALUES (?, ?, ?, ?, '{}', '{"artworkSource":"none"}', 1, 1, 9e15)`,
        id,
        `${url}?${id}`,
        title,
        JSON.stringify({
          schemaVersion: 3,
          source: { title: "dark-series-8713", pageTitle: "Dark (2017)" },
          extraction: { extractedLinks: [], extractedAt: 5 },
          playback: { openedUrls: [] },
        })
      )
    insert("address", "dark-series-8713")
    insert("renamed", "My show")
    sql.exec("DELETE FROM account_meta WHERE key = 'storage_revision'")

    prepareLinkStorage(storage)

    const links = new LinkStorage(sql)
    expect(links.read("address")).toMatchObject({
      title: "Dark (2017)",
      artwork_json: null,
    })
    expect(links.read("renamed")).toMatchObject({
      title: "My show",
      artwork_json: null,
    })
  })
})

const operation = oneof(
  record({
    kind: constant("markOpened" as const),
    linkUrl: constantFrom(ROOT, ...FILE_URLS),
  }),
  record({
    kind: constant("cacheMirrors" as const),
    lazyItemUrl: constantFrom(...FILE_URLS),
    mirrors,
  }),
  record({
    kind: constant("attachFolder" as const),
    index: nat({ max: 3 }),
    children: files,
  }).map(({ kind, index, children }) => ({
    kind,
    linkKey: `folder-${index}`,
    linkUrl: `https://files.example/folder-${index}`,
    children,
  })),
  record({
    kind: constant("removeExtractedLinks" as const),
    indexes: array(fileIndex, { maxLength: 3 }),
  }).map(({ kind, indexes }) => ({
    kind,
    linkKeys: indexes.map((index) => `file-${index}`),
  })),
  record({
    kind: constant("replaceExtraction" as const),
    extractedLinks: tree,
  }),
  record({
    kind: constant("setArtwork" as const),
    providerId: integer({ min: 1, max: 99 }),
    title: constant("Film"),
  })
)

it("gives every device the same folder from small changes as from a full load", async () => {
  await assert(
    asyncProperty(
      metadata,
      array(operation, { minLength: 1, maxLength: 12 }),
      async (first, operations) => {
        await openLibrary(({ library, store, clock, deltas }) => {
          const { result } = library.save({
            operationId: "save",
            url: ROOT,
            title: "Films",
            metaJson: JSON.stringify(first),
            queued: false,
          })
          const loadFiles = (device: ReturnType<typeof createLinksStore>) => {
            if (device.getFilesState(result.id) !== "current") {
              device.applyFiles(
                linkFilesResponseSchema.parse(
                  JSON.parse(library.filesResponse([result.id]))
                ).files
              )
            }
            expect(device.getFilesState(result.id)).toBe("current")
          }
          const openDevice = () => {
            const device = createLinksStore()
            device.applySnapshot({
              version: store.readVersion(),
              links: library.list(),
            })
            loadFiles(device)
            return device
          }
          const follower = openDevice()
          let expected = first
          for (const [index, change] of operations.entries()) {
            clock.now += 1
            expected = applyLinkOperation(
              expected,
              change satisfies LinkOperation,
              clock.now
            )
            library.applyOperation(`change-${index}`, result.id, change)
            const delta = deltas.at(-1)
            if (!delta) {
              throw new Error("The change was not sent")
            }
            const { op, fromVersion, version } = delta
            const outcome = follower.applyDelta({
              fromVersion,
              version,
              ops: [structuredClone(op)],
            })
            expect(outcome).toBe(op.kind === "resync" ? "gap" : "applied")
            if (outcome === "gap") {
              follower.applySnapshot({ version, links: library.list() })
            }
            loadFiles(follower)
          }
          const [followed] = follower.getState().items
          const [loaded] = openDevice().getState().items
          const row = library.read(result.id)
          expect(followed && normalize(followed.metadata)).toEqual(
            loaded && normalize(loaded.metadata)
          )
          expect(row && normalize(library.metadata(row))).toEqual(
            normalize(expected)
          )
          expect(loaded && normalize(loaded.metadata)).toEqual(
            normalize(expected)
          )
          expect(readLibraryUsage(store.sql)).toEqual(
            measureLibraryUsage(store.sql)
          )
        })
      }
    ),
    { numRuns: 100 }
  )
})
