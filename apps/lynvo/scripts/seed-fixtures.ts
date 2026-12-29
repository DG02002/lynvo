import type { ExtractedLink } from "../app/features/links/types"

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000
const MINUTE_MS = 60 * 1000

type LinkNode = ExtractedLink

export interface LinkFixture {
  readonly slug: string
  readonly url: string
  readonly title: string
  readonly daysAgo: number
  readonly pluginId: string
  readonly pluginName: string
  readonly nodes: ReadonlyArray<LinkNode>
  readonly resolvedMirrors?: Readonly<Record<string, Array<LinkNode>>>
  readonly openedPlayableSlugs?: ReadonlyArray<string>
  readonly failure?: string
  readonly failureCode?: string
  readonly failureHttpStatus?: number
}

interface PlayableNodeInput {
  readonly key: string
  readonly label: string
  readonly url: string
  readonly expiry?: number
  readonly size?: string
}

export const sourceUrl = (path: string): string =>
  `https://drive.example.invalid/0:/Lynvo%20Demo/${path}`

export const playableUrl = (slug: string): string =>
  `https://media.example.invalid/lynvo-demo/${slug}.mkv`

export const playableNode = ({
  key,
  label,
  url,
  expiry,
  size,
}: PlayableNodeInput): LinkNode => ({
  nodeKey: key,
  label,
  type: "file",
  mediaNodeKind: "playable",
  url,
  expiry,
  size,
})

export const groupNode = (
  key: string,
  label: string,
  children: ReadonlyArray<LinkNode>
): LinkNode => ({
  nodeKey: key,
  label,
  type: "folder",
  mediaNodeKind: "group",
  childrenResolved: true,
  children: [...children],
})

export const resolvableNode = (key: string, label: string): LinkNode => ({
  nodeKey: key,
  label,
  type: "folder",
  mediaNodeKind: "resolvable",
  nodeUrl: sourceUrl(`Unresolved/${key}/`),
  resourceId: `docs-${key}`,
  childrenResolved: false,
  resolutionKind: "folder",
})

interface DocsMediaFixtureInput {
  readonly slug: string
  readonly title: string
  readonly filename: string
  readonly daysAgo: number
  readonly size: string
  readonly openedPlayableSlugs?: ReadonlyArray<string> | "self"
  readonly expiry?: number
}

export const docsMediaFixture = ({
  slug,
  title,
  filename,
  daysAgo,
  size,
  openedPlayableSlugs,
  expiry,
}: DocsMediaFixtureInput): LinkFixture => {
  const playableSlugs =
    openedPlayableSlugs === "self" ? [slug] : openedPlayableSlugs
  const fixture = {
    slug,
    url: sourceUrl(`Media/${slug}/${encodeURIComponent(filename)}`),
    title,
    daysAgo,
    pluginId: "direct-media",
    pluginName: "Direct Media",
    nodes: [
      playableNode({
        key: `${slug}-file`,
        label: filename,
        url: playableUrl(slug),
        expiry,
        size,
      }),
    ],
  }
  return playableSlugs
    ? { ...fixture, openedPlayableSlugs: playableSlugs }
    : fixture
}

const SANDMAN_EPISODES = [
  { season: "01", episode: "01", size: "4.2 GB" },
  { season: "01", episode: "02", size: "4.0 GB" },
  { season: "02", episode: "01", size: "4.5 GB" },
  { season: "02", episode: "02", size: "4.3 GB" },
] as const
type SandmanSeason = (typeof SANDMAN_EPISODES)[number]["season"]

const createSandmanEpisodeNodes = (season: SandmanSeason, keyPrefix: string) =>
  SANDMAN_EPISODES.flatMap(({ episode, size, season: episodeSeason }) => {
    if (episodeSeason !== season) {
      return []
    }
    const seasonEpisode = `s${season}e${episode}`
    return playableNode({
      key: `${keyPrefix}-${seasonEpisode}`,
      label: `S${season}E${episode}.mkv`,
      url: playableUrl(`the-sandman-${seasonEpisode}`),
      size,
    })
  })

interface ShowEpisodeInput {
  readonly episode: string
  readonly size: string
  readonly expiry?: number
}
const createEpisodeNodes = (
  slug: string,
  season: string,
  episodes: ReadonlyArray<ShowEpisodeInput>
): Array<LinkNode> =>
  episodes.map(({ episode, size, expiry }) => {
    const seasonEpisode = `s${season}e${episode}`
    return playableNode({
      key: `${slug}-${seasonEpisode}`,
      label: `S${season}E${episode}.mkv`,
      url: playableUrl(`${slug}-${seasonEpisode}`),
      expiry,
      size,
    })
  })

const sampleFormats = [
  ["1080p A", 1024],
  ["1080p B", 744],
  ["1080p C", 1280],
  ["1080p D", 720],
  ["1080p E", 1376],
  ["720p A", 584],
  ["720p B", 352],
  ["720p C", 624],
  ["1080p F", 5120],
] as const

const createSampleSeries = (): LinkFixture => {
  const resolvedMirrors: Record<string, Array<LinkNode>> = {}
  const nodes = [1, 2, 3, 4].map((season) => {
    const badge = "S0" + season
    const key = "sample-" + badge
    const formats = season <= 2 ? sampleFormats : sampleFormats.slice(0, 8)
    const folders = formats.map(([label, megabytes]) => {
      const folderKey = key + "-" + label.replace(" ", "-")
      const episodes = Array.from({ length: 13 }, (_, position): LinkNode => {
        const episode = "E" + String(position + 1).padStart(2, "0")
        const nodeKey = folderKey + "-" + episode
        const nodeUrl = "https://mirror.example.invalid/" + nodeKey
        const filename = badge + episode + ".mkv"
        const size = megabytes + position * 7 + " MB"
        resolvedMirrors[nodeUrl] = [
          playableNode({
            key: nodeKey + "-file",
            label: filename,
            url: playableUrl(nodeKey),
            size,
          }),
        ]
        return {
          nodeKey,
          nodeUrl,
          label: filename,
          size,
          type: "folder",
          mediaNodeKind: "resolvable",
          resolutionKind: "mirrors",
          sourceName: "Sample server",
          badge: label,
        }
      })
      return Object.assign(groupNode(folderKey, label, episodes), {
        badge: episodes.length + " EP",
        selectable: true,
      })
    })
    return Object.assign(groupNode(key, "Season " + season, folders), {
      badge,
      selectable: false,
    })
  })
  return {
    slug: "sample-series",
    title: "Overlord (2015)",
    daysAgo: 0,
    url: sourceUrl("Sample%20Series/"),
    pluginId: "sample-series",
    pluginName: "Sample source",
    nodes,
    resolvedMirrors,
  }
}

export const createDocsLinkFixtures = (
  seedTime: number
): ReadonlyArray<LinkFixture> => [
  createSampleSeries(),
  {
    slug: "drive-library",
    url: sourceUrl("TV%20Shows/"),
    title: "TV Shows",
    daysAgo: 12,
    pluginId: "bhadoo-google-drive-index",
    pluginName: "Bhadoo’s Google Drive Index",
    nodes: [
      groupNode("library-mindhunter", "Mindhunter", [
        groupNode("library-mindhunter-s01", "Season 01", [
          playableNode({
            key: "library-mindhunter-s01e01",
            label: "S01E01.mkv",
            url: playableUrl("mindhunter-s01e01"),
            size: "1.2 GB",
          }),
        ]),
        resolvableNode("mindhunter-season-02", "Season 02"),
      ]),
      groupNode("library-the-sandman", "The Sandman", [
        groupNode("library-the-sandman-s01", "Season 01", [
          ...createSandmanEpisodeNodes("01", "library-the-sandman"),
        ]),
        groupNode("library-the-sandman-s02", "Season 02", [
          ...createSandmanEpisodeNodes("02", "library-the-sandman"),
        ]),
      ]),
    ],
  },
  {
    slug: "movies-library",
    url: sourceUrl("Movies/"),
    title: "Movies",
    daysAgo: 12,
    pluginId: "bhadoo-google-drive-index",
    pluginName: "Bhadoo’s Google Drive Index",
    nodes: [
      playableNode({
        key: "library-12-angry-men",
        label: "Video 02.mkv",
        url: playableUrl("12-angry-men-1957"),
        size: "1.6 GB",
      }),
      playableNode({
        key: "library-taxi-driver",
        label: "Video 03.mkv",
        url: playableUrl("taxi-driver-1976"),
        size: "2.1 GB",
      }),
    ],
  },
  {
    slug: "the-bear-season-03",
    url: sourceUrl("The%20Bear/Season%2003/"),
    title: "The Bear",
    daysAgo: 0,
    pluginId: "onedrive-index",
    pluginName: "Spencerwooo’s OneDrive Vercel Index",
    nodes: [
      groupNode("the-bear-show", "The Bear", [
        groupNode("the-bear-s03", "Season 03", [
          playableNode({
            key: "the-bear-s03e01",
            label: "S03E01.mkv",
            url: playableUrl("the-bear-s03e01"),
            size: "1.9 GB",
          }),
        ]),
      ]),
    ],
  },
  docsMediaFixture({
    slug: "severance-s01e01",
    title: "Severance",
    filename: "S01E01.mkv",
    daysAgo: 0,
    size: "2.2 GB",
  }),
  docsMediaFixture({
    slug: "the-sandman-s02e02",
    title: "The Sandman",
    filename: "S02E02.mkv",
    daysAgo: 0,
    size: "4.3 GB",
  }),
  docsMediaFixture({
    slug: "12-angry-men-1957",
    title: "12 Angry Men",
    filename: "Video 07.mkv",
    daysAgo: 0,
    size: "1.6 GB",
    openedPlayableSlugs: "self",
  }),
  docsMediaFixture({
    slug: "taxi-driver-1976",
    title: "Taxi Driver",
    filename: "Video 08.mkv",
    daysAgo: 0,
    size: "2.1 GB",
  }),
  docsMediaFixture({
    slug: "mindhunter-s01e01",
    title: "Mindhunter",
    filename: "S01E01.mkv",
    daysAgo: 0,
    size: "1.2 GB",
  }),
  docsMediaFixture({
    slug: "when-life-gives-you-tangerines-s01e01",
    title: "When Life Gives You Tangerines",
    filename: "S01E01.mkv",
    daysAgo: 0,
    size: "1.3 GB",
    openedPlayableSlugs: "self",
  }),
  docsMediaFixture({
    slug: "frieren-s01e01",
    title: "Frieren: Beyond Journey's End",
    filename: "S01E01.mkv",
    daysAgo: 1,
    size: "1.4 GB",
  }),
  docsMediaFixture({
    slug: "solo-leveling-s02e01",
    title: "Solo Leveling",
    filename: "S02E01.mkv",
    daysAgo: 1,
    size: "1.1 GB",
  }),
  docsMediaFixture({
    slug: "shawshank-redemption-1994",
    title: "The Shawshank Redemption",
    filename: "Video 13.mkv",
    daysAgo: 1,
    size: "8.4 GB",
  }),
  docsMediaFixture({
    slug: "godfather-1972",
    title: "The Godfather",
    filename: "Video 14.mkv",
    daysAgo: 1,
    size: "9.1 GB",
  }),
  docsMediaFixture({
    slug: "breaking-bad-s01e01",
    title: "Breaking Bad",
    filename: "S01E01.mkv",
    daysAgo: 1,
    size: "1.8 GB",
    openedPlayableSlugs: "self",
  }),
  {
    slug: "sopranos-failed-extraction",
    url: sourceUrl("TV%20Shows/01/S01E01.mkv"),
    title: "The Sopranos",
    daysAgo: 1,
    pluginId: "bhadoo-google-drive-index",
    pluginName: "Bhadoo’s Google Drive Index",
    nodes: [],
    failure: "This link no longer exists on the source site.",
    failureCode: "SOURCE_NOT_FOUND",
    failureHttpStatus: 404,
  },
  docsMediaFixture({
    slug: "oppenheimer-2023",
    title: "Oppenheimer",
    filename: "Video 17.mkv",
    daysAgo: 2,
    size: "21.3 GB",
    expiry: seedTime + 8 * DAY_MS,
  }),
  docsMediaFixture({
    slug: "dark-knight-2008",
    title: "The Dark Knight",
    filename: "Video 18.mkv",
    daysAgo: 2,
    size: "11.2 GB",
  }),
  docsMediaFixture({
    slug: "chernobyl-s01e01",
    title: "Chernobyl",
    filename: "S01E01.mkv",
    daysAgo: 2,
    size: "2.0 GB",
  }),
  docsMediaFixture({
    slug: "pulp-fiction-1994",
    title: "Pulp Fiction",
    filename: "Video 20.mkv",
    daysAgo: 2,
    size: "8.2 GB",
  }),
  docsMediaFixture({
    slug: "green-mile-1999",
    title: "The Green Mile",
    filename: "Video 21.mkv",
    daysAgo: 2,
    size: "7.4 GB",
  }),
  docsMediaFixture({
    slug: "hunter-x-hunter-s01e01",
    title: "Hunter x Hunter",
    filename: "S01E01.mkv",
    daysAgo: 2,
    size: "1.2 GB",
  }),
  docsMediaFixture({
    slug: "interstellar-2014",
    title: "Interstellar",
    filename: "Video 23.mkv",
    daysAgo: 2,
    size: "12.6 GB",
  }),
  docsMediaFixture({
    slug: "paperman-2012",
    title: "Paperman",
    filename: "Video 24.mkv",
    daysAgo: 2,
    size: "310 MB",
  }),
  docsMediaFixture({
    slug: "planet-earth-ii-s01e01",
    title: "Planet Earth II",
    filename: "S01E01.mkv",
    daysAgo: 4,
    size: "4.8 GB",
  }),
  docsMediaFixture({
    slug: "severance-s02e03",
    title: "Severance",
    filename: "S02E03.mkv",
    daysAgo: 4,
    size: "2.4 GB",
    expiry: seedTime + 3 * DAY_MS + 5 * HOUR_MS + 30 * MINUTE_MS,
  }),
  docsMediaFixture({
    slug: "the-prestige-2006",
    title: "The Prestige",
    filename: "Video 27.mkv",
    daysAgo: 4,
    size: "11.7 GB",
  }),
  docsMediaFixture({
    slug: "the-wire-s01e01",
    title: "The Wire",
    filename: "S01E01.mkv",
    daysAgo: 4,
    size: "1.6 GB",
  }),
  {
    slug: "the-sandman-season-01",
    url: sourceUrl("The%20Sandman/Season%2001/"),
    title: "The Sandman",
    daysAgo: 4,
    pluginId: "bhadoo-google-drive-index",
    pluginName: "Bhadoo’s Google Drive Index",
    nodes: [
      groupNode("sandman-s01-show", "The Sandman", [
        groupNode("sandman-s01-folder", "Season 01", [
          ...createSandmanEpisodeNodes("01", "sandman"),
        ]),
      ]),
    ],
  },
  {
    slug: "the-sandman-season-02",
    url: sourceUrl("The%20Sandman/Season%2002/"),
    title: "The Sandman",
    daysAgo: 4,
    pluginId: "onedrive-index",
    pluginName: "Spencerwooo’s OneDrive Vercel Index",
    nodes: [
      groupNode("sandman-s02-show", "The Sandman", [
        groupNode("sandman-s02-folder", "Season 02", [
          ...createSandmanEpisodeNodes("02", "sandman"),
        ]),
      ]),
    ],
  },
  {
    slug: "frieren-season-01",
    url: sourceUrl("Frieren/Season%2001/"),
    title: "Frieren: Beyond Journey's End",
    daysAgo: 4,
    pluginId: "bhadoo-google-drive-index",
    pluginName: "Bhadoo’s Google Drive Index",
    openedPlayableSlugs: ["frieren-s01e01", "frieren-s01e02", "frieren-s01e03"],
    nodes: [
      groupNode("frieren-s01-show", "Frieren: Beyond Journey's End", [
        groupNode("frieren-s01-folder", "Season 01", [
          ...createEpisodeNodes("frieren", "01", [
            {
              episode: "01",
              size: "1.4 GB",
            },
            {
              episode: "02",
              size: "1.3 GB",
            },
            { episode: "03", size: "1.4 GB" },
            {
              episode: "04",
              size: "1.3 GB",
            },
            {
              episode: "05",
              size: "1.4 GB",
            },
            {
              episode: "06",
              size: "1.3 GB",
            },
            {
              episode: "07",
              size: "1.4 GB",
            },
            { episode: "08", size: "1.3 GB" },
            { episode: "09", size: "1.4 GB" },
            { episode: "10", size: "1.3 GB" },
            {
              episode: "11",
              size: "1.4 GB",
            },
            { episode: "12", size: "1.3 GB" },
          ]),
        ]),
      ]),
    ],
  },
  docsMediaFixture({
    slug: "godfather-part-two-1974-expired",
    title: "The Godfather Part II",
    filename: "Video 29.mkv",
    daysAgo: 10,
    size: "10.4 GB",
    expiry: seedTime - MINUTE_MS,
  }),
  docsMediaFixture({
    slug: "lord-of-the-rings-return-of-the-king-2003",
    title: "The Lord of the Rings: The Return of the King",
    filename: "Video 30.mkv",
    daysAgo: 10,
    size: "15.3 GB",
  }),
  docsMediaFixture({
    slug: "schindlers-list-1993",
    title: "Schindler's List",
    filename: "Video 31.mkv",
    daysAgo: 10,
    size: "11.0 GB",
  }),
  docsMediaFixture({
    slug: "lord-of-the-rings-fellowship-2001",
    title: "The Lord of the Rings: The Fellowship of the Ring",
    filename: "Video 32.mkv",
    daysAgo: 10,
    size: "14.8 GB",
  }),
  docsMediaFixture({
    slug: "band-of-brothers-s01e01",
    title: "Band of Brothers",
    filename: "S01E01.mkv",
    daysAgo: 10,
    size: "3.6 GB",
  }),
  {
    slug: "severance-season-01",
    url: sourceUrl("Severance/Season%2001/"),
    title: "Severance",
    daysAgo: 1,
    pluginId: "bhadoo-google-drive-index",
    pluginName: "Bhadoo’s Google Drive Index",
    openedPlayableSlugs: ["severance-s01e01", "severance-s01e02"],
    nodes: [
      groupNode("severance-s01-show", "Severance", [
        groupNode("severance-s01-folder", "Season 01", [
          ...createEpisodeNodes("severance", "01", [
            { episode: "01", size: "2.2 GB" },
            { episode: "02", size: "2.3 GB" },
            { episode: "03", size: "2.1 GB" },
            { episode: "04", size: "2.2 GB" },
            {
              episode: "05",
              size: "2.4 GB",
            },
            {
              episode: "06",
              size: "2.3 GB",
              expiry: seedTime + 2 * DAY_MS,
            },
          ]),
        ]),
      ]),
    ],
  },
  {
    slug: "tangerines-season-01",
    url: sourceUrl("When%20Life%20Gives%20You%20Tangerines/Season%2001/"),
    title: "When Life Gives You Tangerines",
    daysAgo: 1,
    pluginId: "bhadoo-google-drive-index",
    pluginName: "Bhadoo’s Google Drive Index",
    nodes: [
      groupNode("tangerines-s01-show", "When Life Gives You Tangerines", [
        groupNode("tangerines-s01-folder", "Season 01", [
          ...createEpisodeNodes("when-life-gives-you-tangerines", "01", [
            { episode: "01", size: "1.3 GB" },
            { episode: "02", size: "1.2 GB" },
            { episode: "05", size: "1.3 GB" },
            { episode: "06", size: "1.2 GB" },
          ]),
          playableNode({
            key: "tangerines-s01e03e04",
            label: "S01E03-E04.mkv",
            url: playableUrl("when-life-gives-you-tangerines-s01e03e04"),
            size: "2.6 GB",
          }),
        ]),
      ]),
    ],
  },
  {
    slug: "breaking-bad-season-01",
    url: sourceUrl("Breaking%20Bad/Season%2001/"),
    title: "Breaking Bad",
    daysAgo: 5,
    pluginId: "onedrive-index",
    pluginName: "Spencerwooo’s OneDrive Vercel Index",
    nodes: [
      groupNode("breaking-bad-show", "Breaking Bad", [
        groupNode("breaking-bad-s01", "Season 01", [
          ...createEpisodeNodes("breaking-bad", "01", [
            { episode: "01", size: "1.8 GB" },
            { episode: "02", size: "1.7 GB" },
            {
              episode: "03",
              size: "1.7 GB",
            },
            { episode: "04", size: "1.8 GB" },
            { episode: "05", size: "1.7 GB" },
            {
              episode: "06",
              size: "1.8 GB",
            },
            {
              episode: "07",
              size: "1.9 GB",
            },
          ]),
        ]),
        groupNode("breaking-bad-specials", "Specials", [
          playableNode({
            key: "breaking-bad-s00e01",
            label: "S00E01.mkv",
            url: playableUrl("breaking-bad-s00e01"),
            size: "320 MB",
          }),
        ]),
      ]),
    ],
  },
  {
    slug: "the-last-of-us-season-01",
    url: sourceUrl("The%20Last%20of%20Us/Season%2001/"),
    title: "The Last of Us",
    daysAgo: 5,
    pluginId: "bhadoo-google-drive-index",
    pluginName: "Bhadoo’s Google Drive Index",
    nodes: [
      groupNode("the-last-of-us-show", "The Last of Us", [
        groupNode("the-last-of-us-s01", "Season 01", [
          playableNode({
            key: "the-last-of-us-s01e01",
            label: "S01E01.mkv",
            url: playableUrl("the-last-of-us-s01e01"),
            size: "5.8 GB",
          }),
          playableNode({
            key: "the-last-of-us-s01e02",
            label: "S01E02.mkv",
            url: playableUrl("the-last-of-us-s01e02"),
            size: "5.2 GB",
          }),
          playableNode({
            key: "the-last-of-us-s01e03",
            label: "S01E03.mkv",
            url: playableUrl("the-last-of-us-s01e03"),
            size: "6.1 GB",
          }),
        ]),
        resolvableNode("the-last-of-us-season-02", "Season 02"),
      ]),
    ],
  },
  {
    slug: "downloads-mixed-folder",
    url: sourceUrl("Downloads/"),
    title: "Downloads",
    daysAgo: 6,
    pluginId: "bhadoo-google-drive-index",
    pluginName: "Bhadoo’s Google Drive Index",
    nodes: [
      playableNode({
        key: "downloads-everything-everywhere",
        label: "Video 39.mkv",
        url: playableUrl("everything-everywhere-all-at-once-2022"),
        size: "11.9 GB",
      }),
      playableNode({
        key: "downloads-whiplash",
        label: "Video 40.mkv",
        url: playableUrl("whiplash-2014"),
        size: "2.6 GB",
      }),
      playableNode({
        key: "downloads-succession-s04e01",
        label: "S04E01.mkv",
        url: playableUrl("succession-s04e01"),
        size: "1.5 GB",
      }),
    ],
  },
  docsMediaFixture({
    slug: "the-office-us-s01e01",
    title: "The Office (US)",
    filename: "S01E01.mkv",
    daysAgo: 7,
    size: "1.1 GB",
  }),
  docsMediaFixture({
    slug: "the-office-uk-s01e01",
    title: "The Office (UK)",
    filename: "S01E01.mkv",
    daysAgo: 7,
    size: "740 MB",
  }),
  docsMediaFixture({
    slug: "parasite-2019",
    title: "Parasite",
    filename: "Video 44.mkv",
    daysAgo: 8,
    size: "6.8 GB",
  }),
  {
    slug: "mr-robot-failed-extraction",
    url: sourceUrl("TV%20Shows/02/S01E01.mkv"),
    title: "Mr. Robot",
    daysAgo: 9,
    pluginId: "bhadoo-google-drive-index",
    pluginName: "Bhadoo’s Google Drive Index",
    nodes: [],
    failure: "The Source timed out while resolving this link.",
    failureCode: "TEMPORARY_FAILURE",
    failureHttpStatus: 500,
  },
  docsMediaFixture({
    slug: "blade-runner-2049-2017",
    title: "Blade Runner 2049",
    filename: "Video 46.mkv",
    daysAgo: 10,
    size: "68.5 GB",
  }),
]

export const linkMetadata = (
  fixture: LinkFixture,
  pluginServerId: string,
  seedTime: number
) => {
  const metadata = {
    schemaVersion: 3,
    source: {
      pluginId: fixture.pluginId,
      pluginName: fixture.pluginName,
      pluginServerId,
      sourceName: fixture.pluginName,
    },
    extraction: { extractedLinks: fixture.nodes, extractedAt: seedTime },
    playback: {
      openedUrls: [],
      resolvedMirrors: fixture.resolvedMirrors ?? {},
    },
  }
  if (fixture.failure === undefined) {
    return JSON.stringify(metadata)
  }
  return JSON.stringify({
    ...metadata,
    debugLog: [
      {
        at: seedTime,
        pluginServerId,
        pluginId: fixture.pluginId,
        requestId: `docs-seed-${fixture.slug}`,
        outcome: "failed",
        errorCode: fixture.failureCode ?? "UNSUPPORTED_URL",
        detail: "This local fixture made no upstream request.",
        httpStatus: fixture.failureHttpStatus ?? 422,
        durationMs: 0,
        attempt: 1,
      },
    ],
  })
}
