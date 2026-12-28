import { expect, it } from "vitest"
import type { ExtractedLink } from "~shared/extracted-link"
import { keepVideoQualities } from "~shared/video-quality"

const file = (label: string): ExtractedLink => ({
  label,
  url: `https://cdn.example/${encodeURIComponent(label)}`,
  type: "file",
  mediaNodeKind: "playable",
})

const folder = (
  label: string,
  children: Array<ExtractedLink>
): ExtractedLink => ({
  label,
  type: "folder",
  mediaNodeKind: "group",
  children,
})

interface Tree {
  readonly [label: string]: Tree
}

const read = (links: ReadonlyArray<ExtractedLink>): Tree =>
  Object.fromEntries(
    links.map(({ label, children }) => [label, read(children ?? [])])
  )

const SHOW = [
  folder("S01", [
    folder("2160p WEB-DL", [file("S01E01.2160p.mkv")]),
    folder("1080p WEB-DL", [file("S01E01.1080p.mkv"), file("E02.mkv")]),
    folder("720p HEVC", [file("S01E01_720p_x265.mkv")]),
  ]),
  folder("S02", [folder("4K HDR", [file("S02E01.UHD.mkv")])]),
  file("Extras.mkv"),
]

it("keeps everything while no quality is chosen", () => {
  expect(keepVideoQualities(SHOW, [])).toBe(SHOW)
})

it("keeps the chosen quality and whatever names no quality", () => {
  expect(read(keepVideoQualities(SHOW, ["1080p"]))).toEqual({
    S01: { "1080p WEB-DL": { "S01E01.1080p.mkv": {}, "E02.mkv": {} } },
    S02: { "4K HDR": { "S02E01.UHD.mkv": {} } },
    "Extras.mkv": {},
  })
})

it("keeps several chosen qualities", () => {
  const [season] = keepVideoQualities(SHOW, ["2160p", "720p"])
  expect(Object.keys(read(season.children ?? []))).toEqual([
    "2160p WEB-DL",
    "720p HEVC",
  ])
})

it.each([
  ["Film.2160p.4kHdHub.mkv", "2160p"],
  ["Film.1080p.4kHdHub.mkv", "1080p"],
  ["Film.1080p.DS4K.mkv", "1080p"],
  ["Film.4K.mkv", "2160p"],
  ["Film [720p].mkv", "720p"],
])("reads %s as %s", (label, quality) => {
  const links = [
    file(label),
    file("Other.2160p.mkv"),
    file("Other.1080p.mkv"),
    file("Other.720p.mkv"),
  ]
  const wanted = (["2160p", "1080p", "720p"] as const).filter(
    (candidate) => candidate === quality
  )
  expect(Object.keys(read(keepVideoQualities(links, wanted)))).toEqual([
    label,
    `Other.${quality}.mkv`,
  ])
})
