import {
  LIBRARY_LIMIT_BYTES,
  LYNVO_PLUGIN_SERVER_ID,
} from "../shared/constants.ts"
import {
  createDocsLinkFixtures,
  docsMediaFixture,
  groupNode,
  linkMetadata,
  playableNode,
  playableUrl,
  resolvableNode,
  sourceUrl,
} from "./seed-fixtures.ts"
import type { LinkFixture } from "./seed-fixtures.ts"
import { createListingFixtures } from "./seed-listings.ts"

export const SEED_SIZES = [
  "empty",
  "small",
  "docs",
  "library",
  "large",
  "full",
  "most",
  "widest",
] as const
export type SeedSize = (typeof SEED_SIZES)[number]

const LARGE_LINK_COUNT = 250
const FULL_LIBRARY_BYTES = LIBRARY_LIMIT_BYTES - 16 * 1024
const DEEPEST_FOLDER_LEVELS = 60
const LONGEST_SEASON_EPISODES = 400
const DAYS_KEPT = 29

const FILMS: ReadonlyArray<readonly [title: string, year: number]> = [
  ["Alien", 1979],
  ["Amadeus", 1984],
  ["Arrival", 2016],
  ["Back to the Future", 1985],
  ["Casablanca", 1942],
  ["Chinatown", 1974],
  ["City of God", 2002],
  ["Coco", 2017],
  ["Dune", 2021],
  ["Fargo", 1996],
  ["Fight Club", 1999],
  ["Gladiator", 2000],
  ["Goodfellas", 1990],
  ["Heat", 1995],
  ["Inception", 2010],
  ["Jaws", 1975],
  ["Jurassic Park", 1993],
  ["Léon: The Professional", 1994],
  ["Memento", 2000],
  ["Moonlight", 2016],
  ["No Country for Old Men", 2007],
  ["Oldboy", 2003],
  ["Oppenheimer", 2023],
  ["Princess Mononoke", 1997],
  ["Psycho", 1960],
  ["Rear Window", 1954],
  ["Se7en", 1995],
  ["Seven Samurai", 1954],
  ["Spirited Away", 2001],
  ["The Matrix", 1999],
  ["The Shining", 1980],
  ["The Thing", 1982],
  ["There Will Be Blood", 2007],
  ["Toy Story", 1995],
  ["Up", 2009],
  ["Vertigo", 1958],
  ["WALL·E", 2008],
  ["Your Name.", 2016],
  ["Zodiac", 2007],
]

const pad = (value: number, length = 2): string =>
  String(value).padStart(length, "0")

const folderFixture = (
  slug: string,
  title: string,
  nodes: LinkFixture["nodes"]
): LinkFixture => ({
  slug,
  url: sourceUrl(`${encodeURIComponent(title)}/`),
  title,
  daysAgo: 0,
  pluginId: "bhadoo-google-drive-index",
  pluginName: "Bhadoo’s Google Drive Index",
  nodes,
})

const filmFixture = (index: number): LinkFixture => {
  const [title, year] = FILMS[index] ?? [
    `Sample Film ${pad(index, 4)}`,
    1950 + (index % 75),
  ]
  return docsMediaFixture({
    slug: `film-${index}`,
    title,
    filename: `${title.replaceAll(":", "")} (${year}) - 1080p Blu-ray HEVC.mkv`,
    daysAgo: index % DAYS_KEPT,
    size: `${1 + (index % 9)}.${index % 10} GB`,
  })
}

const folderFiles = (name: string, count: number): LinkFixture["nodes"] =>
  Array.from({ length: count }, (_, index) =>
    playableNode({
      key: `${name}-${index}`,
      label: `Sample Film ${pad(index, 4)} (${1950 + (index % 75)}) - 1080p Blu-ray HEVC.mkv`,
      url: playableUrl(`${name}-${index}`),
      size: `${1 + (index % 9)}.${index % 10} GB`,
    })
  )

const longSeason = (episodes: number): LinkFixture =>
  folderFixture("long-season", "One Piece", [
    groupNode(
      "long-season-01",
      "Season 01",
      Array.from({ length: episodes }, (_, index) =>
        playableNode({
          key: `long-season-${index}`,
          label: `One Piece (1999) - S01E${pad(index + 1, 3)} - 1080p H.264.mkv`,
          url: playableUrl(`one-piece-s01e${pad(index + 1, 3)}`),
          size: "1.1 GB",
        })
      )
    ),
  ])

const deepFolder = (levels: number): LinkFixture => {
  let nodes: LinkFixture["nodes"] = folderFiles("deepest", 2)
  for (let level = levels; level > 0; level -= 1) {
    nodes = [
      groupNode(`deep-${level}`, `Level ${pad(level)}`, nodes),
      ...folderFiles(`deep-level-${level}`, 1),
    ]
  }
  return folderFixture("deep-folder", "Deep Folder", nodes)
}

const measureLink = (fixture: LinkFixture): number =>
  [
    fixture.url,
    fixture.title,
    linkMetadata(fixture, LYNVO_PLUGIN_SERVER_ID, Date.now()),
  ].reduce((total, value) => total + Buffer.byteLength(value), 0)

const wideFolder = (name: string, bytes: number): LinkFixture => {
  const create = (count: number) =>
    folderFixture(name, `Folder ${name}`, folderFiles(name, count))
  const emptyBytes = measureLink(create(0))
  const bytesPerFile = Math.ceil(
    (measureLink(create(1000)) - emptyBytes) / 1000
  )
  return create(Math.max(0, Math.floor((bytes - emptyBytes) / bytesPerFile)))
}

const smallFixtures = (): ReadonlyArray<LinkFixture> => [
  filmFixture(0),
  folderFixture("small-folder", "Weekend", folderFiles("weekend", 2)),
  folderFixture("unopened-folder", "Not opened yet", [
    resolvableNode("unopened", "Season 01"),
  ]),
]

const films = (count: number): ReadonlyArray<LinkFixture> =>
  Array.from({ length: Math.max(0, count) }, (_, index) => filmFixture(index))

const libraryFixtures = (seedTime: number): ReadonlyArray<LinkFixture> => [
  ...createListingFixtures(),
  ...createDocsLinkFixtures(seedTime),
]

const largeFixtures = (seedTime: number): ReadonlyArray<LinkFixture> => {
  const fixtures = [
    ...libraryFixtures(seedTime),
    longSeason(60),
    deepFolder(8),
    wideFolder("wide", 48 * 1024),
  ]
  return [...fixtures, ...films(LARGE_LINK_COUNT - fixtures.length)]
}

const fillLibrary = (
  first: ReadonlyArray<LinkFixture>,
  create: (index: number) => LinkFixture
): ReadonlyArray<LinkFixture> => {
  const fixtures = [...first]
  let free =
    FULL_LIBRARY_BYTES -
    first.reduce((total, fixture) => total + measureLink(fixture), 0)
  for (let index = 0; ; index += 1) {
    const fixture = create(index)
    free -= measureLink(fixture)
    if (free < 0) {
      return fixtures
    }
    fixtures.push(fixture)
  }
}

const fullFixtures = (seedTime: number): ReadonlyArray<LinkFixture> =>
  fillLibrary(
    [
      ...libraryFixtures(seedTime),
      longSeason(LONGEST_SEASON_EPISODES),
      deepFolder(DEEPEST_FOLDER_LEVELS),
      wideFolder("wide", 256 * 1024),
    ],
    filmFixture
  )

const smallestFixture = (index: number): LinkFixture => ({
  slug: `link-${index}`,
  url: `https://a.example/${index}`,
  title: String(index),
  daysAgo: index % DAYS_KEPT,
  pluginId: "",
  pluginName: "",
  nodes: [],
})

export const createSeedFixtures = (
  size: SeedSize,
  seedTime: number
): ReadonlyArray<LinkFixture> => {
  switch (size) {
    case "empty":
      return []
    case "small":
      return smallFixtures()
    case "library":
      return libraryFixtures(seedTime)
    case "large":
      return largeFixtures(seedTime)
    case "full":
      return fullFixtures(seedTime)
    case "most":
      return fillLibrary([], smallestFixture)
    case "widest":
      return [wideFolder("widest", FULL_LIBRARY_BYTES)]
    default:
      return createDocsLinkFixtures(seedTime)
  }
}

export const readSeedSize = (value: string | undefined): SeedSize => {
  const size = SEED_SIZES.find((name) => name === value)
  if (!size) {
    throw new Error(`Choose a seed size: ${SEED_SIZES.join(", ")}.`)
  }
  return size
}
