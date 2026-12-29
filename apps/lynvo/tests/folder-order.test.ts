import { expect, it } from "vitest"
import type { ExtractedLink } from "~shared/extracted-link"

import {
  getFolderTabLevels,
  openFirstTabs,
} from "~/components/save-list/folder-tab-levels"
import { getReleaseFolderName } from "~/features/links/release-folder-name"
import { sortMediaNodes } from "~/features/links/sort-media-entries"

const folder = (label: string, size = "1 GB"): ExtractedLink => ({
  label,
  type: "folder",
  mediaNodeKind: "group",
  children: [
    { label: "E01.mkv", type: "file", mediaNodeKind: "playable", size },
  ],
})

const episode = (label: string, size: string): ExtractedLink => ({
  label,
  size,
  type: "file",
  mediaNodeKind: "resolvable",
  nodeUrl: `https://files.example/${encodeURIComponent(label)}`,
})

const sortLabels = (links: ReadonlyArray<ExtractedLink>) =>
  sortMediaNodes(links).map(({ label }) => label)

it.each([
  ["AVC NF 1080p", "1080p NF AVC"],
  ["AV1 NF 1080p", "1080p NF AV1"],
  ["HEVC NF 1080p DV HDR", "1080p NF DV-HDR"],
  ["HEVC NF 1080p SDR", "1080p NF HEVC SDR"],
  ["HEVC NF 2160p DV HDR", "2160p NF DV-HDR"],
  ["HEVC 2160p SDR", "2160p SDR"],
  ["AVC NF 2160p", "2160p NF AVC"],
  ["x265 1080p WEB-DL", "1080p HEVC WEB-DL"],
  ["1080p NF WEB-DL x264", "1080p NF AVC"],
  [
    "AVC AMZN 1080p WEB-DL [DDP 2.0 · Hindi, Japanese] (2)",
    "1080p AMZN AVC (2) · DDP 2.0 · Hindi, Japanese",
  ],
  ["AVC 1080p BluRay REMUX [5.1 · Hindi]", "1080p AVC REMUX · 5.1 · Hindi"],
  ["AVC 1080p [Extended]", "1080p AVC [Extended]"],
  ["HEVC KCW 1080p (2)", "1080p KCW HEVC (2)"],
  ["HEVC 4K HDR10+", "4K HDR10+"],
  ["Season 1", "Season 1"],
  ["S02 1080p", "S02 1080p"],
  ["My Films 1080p", "My Films 1080p"],
  ["480p 720p 1080p", "480p 720p 1080p"],
])("names %s as %s", (label, name) => {
  expect(getReleaseFolderName(label)).toBe(name)
})

it("lists the highest resolution first, then the largest size", () => {
  expect(
    sortLabels([
      folder("AV1 1080p Show S01", "2 GB"),
      folder("AVC 1080p Show S01", "5 GB"),
      folder("HEVC 2160p SDR Show S01", "6 GB"),
      folder("HEVC 2160p DV HDR Show S01", "7 GB"),
    ])
  ).toEqual([
    "HEVC 2160p DV HDR Show S01",
    "HEVC 2160p SDR Show S01",
    "AVC 1080p Show S01",
    "AV1 1080p Show S01",
  ])
})

it("keeps seasons in order before their resolution", () => {
  expect(
    sortLabels([
      folder("Season 10 2160p"),
      folder("Season 2 720p"),
      folder("Season 2 1080p"),
      folder("Extras 2160p"),
    ])
  ).toEqual([
    "Season 2 1080p",
    "Season 2 720p",
    "Season 10 2160p",
    "Extras 2160p",
  ])
})

it("keeps unresolved episodes in order whatever their size", () => {
  expect(
    sortLabels([
      episode("Show.S01.EP02.1080p.mkv", "9 GB"),
      episode("Show.S01.EP01.1080p.mkv", "1 GB"),
    ])
  ).toEqual(["Show.S01.EP01.1080p.mkv", "Show.S01.EP02.1080p.mkv"])
})

const lazyFolder = (label: string): ExtractedLink => ({
  label,
  type: "folder",
  mediaNodeKind: "resolvable",
  resolutionKind: "folder",
  nodeUrl: `https://files.example/${encodeURIComponent(label)}`,
})

it("never opens a folder that has to be loaded first", () => {
  const links = [lazyFolder("2160p"), folder("1080p")]
  expect(openFirstTabs(links, []).map(({ label }) => label)).toEqual(["1080p"])
  expect(openFirstTabs([lazyFolder("2160p"), lazyFolder("1080p")], [])).toEqual(
    []
  )
})

it("keeps the list where a folder also holds files", () => {
  const links = [folder("1080p"), folder("720p"), episode("E01.mkv", "1 GB")]
  expect(openFirstTabs(links, [])).toEqual([])
  expect(getFolderTabLevels(links, [{ id: "1080p", label: "1080p" }])).toEqual(
    []
  )
})
