import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import subsetFont from "subset-font"

const APP_DIRECTORY = path.resolve(import.meta.dirname, "..")
const SOURCE_DIRECTORY = path.join(
  APP_DIRECTORY,
  "node_modules/@fontsource-variable/inter/files"
)
const OUTPUT_DIRECTORY = path.join(APP_DIRECTORY, "app/assets/fonts")
const WEIGHTS = { min: 100, max: 900 }
const CORE_FEATURES = ["kern", "tnum"]
const MARK_FEATURES = ["ccmp", "locl", "mark", "mkmk"]
const RUPEE = "U+20B9"

interface FontSlice {
  readonly name: string
  readonly source: string
  readonly ranges: string
}

const SLICES: ReadonlyArray<FontSlice> = [
  {
    name: "cyrillic-ext",
    source: "cyrillic-ext",
    ranges:
      "U+0460-052F,U+1C80-1C8A,U+20B4,U+2DE0-2DFF,U+A640-A69F,U+FE2E-FE2F",
  },
  {
    name: "cyrillic",
    source: "cyrillic",
    ranges: "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116",
  },
  { name: "greek-ext", source: "greek-ext", ranges: "U+1F00-1FFF" },
  {
    name: "greek",
    source: "greek",
    ranges:
      "U+0370-0377,U+037A-037F,U+0384-038A,U+038C,U+038E-03A1,U+03A3-03FF",
  },
  {
    name: "vietnamese",
    source: "vietnamese",
    ranges:
      "U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB",
  },
  {
    name: "latin-ext",
    source: "latin-ext",
    ranges:
      "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20B8,U+20BA-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
  },
  { name: "rupee", source: "latin-ext", ranges: RUPEE },
  {
    name: "ext",
    source: "latin",
    ranges:
      "U+00A1-00A8,U+00AA-00B6,U+00B8-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-2012,U+2015-2017,U+201E-2021,U+2023-2025,U+2027-206F,U+20AC,U+2122,U+2191,U+2193,U+2215,U+FEFF,U+FFFD",
  },
  {
    name: "core",
    source: "latin",
    ranges:
      "U+0020-007E,U+00A0,U+00A9,U+00B7,U+2013-2014,U+2018-201D,U+2022,U+2026,U+2212",
  },
]

const listCharacters = (ranges: string): string =>
  ranges
    .split(",")
    .flatMap((range) => {
      const [first = "", last = first] = range.slice(2).split("-")
      const start = Number.parseInt(first, 16)
      const length = Number.parseInt(last, 16) - start + 1
      return Array.from({ length }, (_, index) =>
        String.fromCodePoint(start + index)
      )
    })
    .join("")

const createSlice = async (slice: FontSlice) => {
  const source = await readFile(
    path.join(SOURCE_DIRECTORY, `inter-${slice.source}-wght-normal.woff2`)
  )
  const font = await subsetFont(source, listCharacters(slice.ranges), {
    targetFormat: "woff2",
    keepFeatures:
      slice.name === "core"
        ? CORE_FEATURES
        : [...CORE_FEATURES, ...MARK_FEATURES],
    variationAxes: { wght: WEIGHTS },
  })
  await writeFile(
    path.join(OUTPUT_DIRECTORY, `inter-${slice.name}.woff2`),
    font
  )
  process.stdout.write(
    `${slice.name.padEnd(13)} ${source.length} → ${font.length} bytes\n`
  )
  return `@font-face {
  font-family: "Inter Variable";
  font-style: normal;
  font-display: swap;
  font-weight: ${WEIGHTS.min} ${WEIGHTS.max};
  src: url("./inter-${slice.name}.woff2?no-inline") format("woff2-variations");
  unicode-range: ${slice.ranges};
}`
}

const FALLBACK_FACE = `@font-face {
  font-family: "Inter Fallback";
  src: local("Arial");
  ascent-override: 90.44%;
  descent-override: 22.52%;
  line-gap-override: 0%;
  size-adjust: 107.12%;
}`

await mkdir(OUTPUT_DIRECTORY, { recursive: true })
const faces = await Promise.all(SLICES.map(createSlice))
await writeFile(
  path.join(OUTPUT_DIRECTORY, "inter.css"),
  `${[...faces, FALLBACK_FACE].join("\n\n")}\n`
)
