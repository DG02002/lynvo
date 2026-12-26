import { describe, expect, it } from "vitest"

import { getMediaArtworkRequest } from "~/features/links/media-artwork"
import {
  sortMediaEntries,
  sortMediaNodes,
} from "~/features/links/sort-media-entries"
import type { ExtractedLink } from "~/features/links/types"

const file = (label: string, size?: string): ExtractedLink => ({
  id: `file-${label}`,
  url: `https://media.example/${encodeURIComponent(label)}`,
  label,
  mediaNodeKind: "playable",
  type: "file",
  size,
})

const folder = (
  label: string,
  children: Array<ExtractedLink> = [],
  size?: string
): ExtractedLink => ({
  id: `folder-${label}`,
  url: `https://media.example/folders/${encodeURIComponent(label)}`,
  label,
  mediaNodeKind: "group",
  type: "folder",
  selectable: false,
  children,
  size,
})

const labelsOf = (links: ReadonlyArray<ExtractedLink>) =>
  links.map((link) => link.label)

describe("sortMediaNodes", () => {
  it("orders numbers numerically inside natural labels", () => {
    expect(
      labelsOf(
        sortMediaNodes([
          file("Episode 10"),
          file("Episode 2"),
          file("Episode 1"),
        ])
      )
    ).toEqual(["Episode 1", "Episode 2", "Episode 10"])

    expect(
      labelsOf(
        sortMediaNodes([
          file("Show S02E10.mkv"),
          file("Show S02E01.mkv"),
          file("Show S02E02.mkv"),
        ])
      )
    ).toEqual(["Show S02E01.mkv", "Show S02E02.mkv", "Show S02E10.mkv"])
  })

  it("compares labels case-insensitively", () => {
    expect(labelsOf(sortMediaNodes([file("beta"), file("Alpha")]))).toEqual([
      "Alpha",
      "beta",
    ])
  })

  it("lists folders before files", () => {
    expect(
      labelsOf(
        sortMediaNodes([
          file("A movie.mkv"),
          folder("Z extras", [file("bonus.mkv")]),
        ])
      )
    ).toEqual(["Z extras", "A movie.mkv"])
  })

  it("ranks resolution folders highest first, then folders without a token", () => {
    const labels = [
      "Pack 360p",
      "Pack Extras",
      "Pack 4K",
      "Pack 576p",
      "Pack 8K",
      "Pack 1080p",
      "Pack 2K",
      "Pack 5K",
      "Pack 480p",
      "Pack 720p",
    ]

    expect(
      labelsOf(sortMediaNodes(labels.map((label) => folder(label))))
    ).toEqual([
      "Pack 8K",
      "Pack 5K",
      "Pack 4K",
      "Pack 2K",
      "Pack 1080p",
      "Pack 720p",
      "Pack 576p",
      "Pack 480p",
      "Pack 360p",
      "Pack Extras",
    ])
  })

  it("treats 2160p, 4K, and UHD as the same resolution", () => {
    const sorted = sortMediaNodes([
      folder("Movie UHD", [file("a.mkv", "1 GB")]),
      folder("Movie 1080p", [file("b.mkv", "9 GB")]),
      folder("Movie 2160p", [file("c.mkv", "2 GB")]),
      folder("Movie 4K HDR", [file("d.mkv", "3 GB")]),
    ])

    expect(labelsOf(sorted)).toEqual([
      "Movie 4K HDR",
      "Movie 2160p",
      "Movie UHD",
      "Movie 1080p",
    ])
  })

  it("breaks resolution ties by total size, largest first, across MB and GB", () => {
    const sorted = sortMediaNodes([
      folder("AVC AMZN 1080p WEB-DL", [file("a.mkv", "933.24 MB")]),
      folder("AVC AMZN 720p WEB-DL", [file("b.mkv", "5 GB")]),
      folder("AVC 1080p BluRay REMUX", [file("c.mkv", "1.57 GB")]),
      folder("HEVC AMZN 1080p WEB-DL", [file("d.mkv", "900 MB")]),
      folder("Bigger MB 1080p", [file("e.mkv", "1000 MB")]),
      folder("Smaller GB 1080p", [file("f.mkv", "0.5 GB")]),
    ])

    expect(labelsOf(sorted)).toEqual([
      "AVC 1080p BluRay REMUX",
      "Bigger MB 1080p",
      "AVC AMZN 1080p WEB-DL",
      "HEVC AMZN 1080p WEB-DL",
      "Smaller GB 1080p",
      "AVC AMZN 720p WEB-DL",
    ])
  })

  it("sums the leaf sizes beneath a folder for the size tie-break", () => {
    const sorted = sortMediaNodes([
      folder("Split 1080p", [file("part-one.mkv", "1.05 GB")]),
      folder("Nested 1080p", [
        folder("Disc", [
          file("disc-a.mkv", "1.00 GB"),
          file("disc-b.mkv", "100 MB"),
        ]),
      ]),
    ])

    expect(labelsOf(sorted)).toEqual(["Nested 1080p", "Split 1080p"])
  })

  it("keeps folders without a resolution token after resolution folders, in natural order", () => {
    expect(
      labelsOf(
        sortMediaNodes([
          folder("Bonus 10"),
          folder("Bonus 2"),
          folder("Director 720p"),
        ])
      )
    ).toEqual(["Director 720p", "Bonus 2", "Bonus 10"])
  })

  it("keeps season folders in natural season order even when they name a resolution", () => {
    expect(
      labelsOf(
        sortMediaNodes([
          folder("Season 10"),
          folder("Season 2 Part 2"),
          folder("Season 2"),
          folder("Season 1"),
        ])
      )
    ).toEqual(["Season 1", "Season 2", "Season 2 Part 2", "Season 10"])

    expect(
      labelsOf(
        sortMediaNodes([folder("Season 2 720p"), folder("Season 1 1080p")])
      )
    ).toEqual(["Season 1 1080p", "Season 2 720p"])
  })

  it("orders files naturally without applying quality ranking", () => {
    expect(
      labelsOf(
        sortMediaNodes([file("Movie 1080p.mkv"), file("Movie 720p.mkv")])
      )
    ).toEqual(["Movie 720p.mkv", "Movie 1080p.mkv"])
  })

  it("returns a new array and leaves the input order untouched", () => {
    const input = [file("Episode 10"), file("Episode 2")]
    const sorted = sortMediaNodes(input)

    expect(sorted).not.toBe(input)
    expect(labelsOf(input)).toEqual(["Episode 10", "Episode 2"])
    expect(labelsOf(sorted)).toEqual(["Episode 2", "Episode 10"])
  })
})

describe("sortMediaEntries", () => {
  it("sorts arbitrary rows by their label, keeping the row payload", () => {
    const rows = [
      { title: "Episode 10", rowId: "ten" },
      { title: "Episode 2", rowId: "two" },
    ]

    expect(
      sortMediaEntries(rows, (row) => ({
        label: row.title,
        isFolder: false,
        sizeBytes: 0,
      })).map((row) => row.rowId)
    ).toEqual(["two", "ten"])
  })

  it("keeps mixed episode and extra ordering transitive for every input order", () => {
    const labels = [
      "[SubsPlease] Show S01E09.mkv",
      "Show S01 Extras",
      "Show S01E01.mkv",
    ]
    const permutations = [
      [labels[0], labels[1], labels[2]],
      [labels[0], labels[2], labels[1]],
      [labels[1], labels[0], labels[2]],
      [labels[1], labels[2], labels[0]],
      [labels[2], labels[0], labels[1]],
      [labels[2], labels[1], labels[0]],
    ]
    const expected = [
      "Show S01E01.mkv",
      "[SubsPlease] Show S01E09.mkv",
      "Show S01 Extras",
    ]

    for (const titles of permutations) {
      expect(
        sortMediaEntries(titles, (title) => {
          const request = getMediaArtworkRequest(title)
          return {
            label: title,
            isFolder: false,
            sizeBytes: 0,
            seasonNumber: request?.seasonNumber,
            episodeNumber: request?.episodeNumber,
          }
        })
      ).toEqual(expected)
    }
  })
})
