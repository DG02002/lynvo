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
  readonly expirySource?: "signed-url"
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
  expirySource,
  size,
}: PlayableNodeInput): LinkNode => ({
  nodeKey: key,
  label,
  type: "file",
  mediaNodeKind: "playable",
  url,
  expiry,
  expirySource,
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
    url: sourceUrl(`Media/${encodeURIComponent(filename)}`),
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
        expirySource: expiry === undefined ? undefined : "signed-url",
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
      label: `The Sandman S${season}E${episode} 2160p Blu-ray DV.mkv`,
      url: playableUrl(`the-sandman-${seasonEpisode}`),
      size,
    })
  })

interface ShowEpisodeInput {
  readonly episode: string
  readonly title?: string
  readonly size: string
  readonly expiry?: number
}
const createEpisodeNodes = (
  show: { readonly name: string; readonly year: number; readonly slug: string },
  season: string,
  episodes: ReadonlyArray<ShowEpisodeInput>
): Array<LinkNode> =>
  episodes.map(({ episode, title, size, expiry }) => {
    const seasonEpisode = `s${season}e${episode}`
    const titleSegment = title === undefined ? "" : ` - ${title}`
    return playableNode({
      key: `${show.slug}-${seasonEpisode}`,
      label: `${show.name} (${show.year}) - S${season}E${episode}${titleSegment} - 1080p Blu-ray HEVC.mkv`,
      url: playableUrl(`${show.slug}-${seasonEpisode}`),
      expiry,
      expirySource: expiry === undefined ? undefined : "signed-url",
      size,
    })
  })

export const createDocsLinkFixtures = (
  seedTime: number
): ReadonlyArray<LinkFixture> => [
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
            label:
              "Mindhunter (2017) - S01E01 - Episode 1 - 1080p Blu-ray HEVC.mkv",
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
        label: "12 Angry Men (1957) - 2160p Blu-ray HEVC.mkv",
        url: playableUrl("12-angry-men-1957"),
        size: "1.6 GB",
      }),
      playableNode({
        key: "library-taxi-driver",
        label: "Taxi Driver (1976) - 1080p Blu-ray AVC.mkv",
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
            label: "The Bear (2024) - S03E01 - Next - 1080p WEB-DL H.264.mkv",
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
    filename:
      "Severance (2022) - S01E01 - Good News About Hell - 1080p Blu-ray HEVC.mkv",
    daysAgo: 0,
    size: "2.2 GB",
  }),
  docsMediaFixture({
    slug: "the-sandman-s02e02",
    title: "The Sandman",
    filename: "The Sandman S02E02 2160p Blu-ray DV.mkv",
    daysAgo: 0,
    size: "4.3 GB",
  }),
  docsMediaFixture({
    slug: "12-angry-men-1957",
    title: "12 Angry Men",
    filename: "12 Angry Men (1957) - 2160p Blu-ray HEVC.mkv",
    daysAgo: 0,
    size: "1.6 GB",
    openedPlayableSlugs: "self",
  }),
  docsMediaFixture({
    slug: "taxi-driver-1976",
    title: "Taxi Driver",
    filename: "Taxi Driver (1976) - 1080p Blu-ray AVC.mkv",
    daysAgo: 0,
    size: "2.1 GB",
  }),
  docsMediaFixture({
    slug: "mindhunter-s01e01",
    title: "Mindhunter",
    filename: "Mindhunter (2017) - S01E01 - Episode 1 - 1080p Blu-ray HEVC.mkv",
    daysAgo: 0,
    size: "1.2 GB",
  }),
  docsMediaFixture({
    slug: "when-life-gives-you-tangerines-s01e01",
    title: "When Life Gives You Tangerines",
    filename:
      "When Life Gives You Tangerines (2025) - S01E01 - Episode 1 - 1080p Blu-ray HEVC.mkv",
    daysAgo: 0,
    size: "1.3 GB",
    openedPlayableSlugs: "self",
  }),
  docsMediaFixture({
    slug: "frieren-s01e01",
    title: "Frieren: Beyond Journey's End",
    filename:
      "Frieren Beyond Journey's End (2023) - S01E01 - The End of the Journey - 1080p Blu-ray HEVC.mkv",
    daysAgo: 1,
    size: "1.4 GB",
  }),
  docsMediaFixture({
    slug: "solo-leveling-s02e01",
    title: "Solo Leveling",
    filename: "Solo Leveling (2024) - S02E01 - 1080p Blu-ray HEVC.mkv",
    daysAgo: 1,
    size: "1.1 GB",
  }),
  docsMediaFixture({
    slug: "shawshank-redemption-1994",
    title: "The Shawshank Redemption",
    filename: "The Shawshank Redemption (1994) - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 1,
    size: "8.4 GB",
  }),
  docsMediaFixture({
    slug: "godfather-1972",
    title: "The Godfather",
    filename: "The Godfather (1972) - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 1,
    size: "9.1 GB",
  }),
  docsMediaFixture({
    slug: "breaking-bad-s01e01",
    title: "Breaking Bad",
    filename: "Breaking Bad (2008) - S01E01 - Pilot - 1080p Blu-ray HEVC.mkv",
    daysAgo: 1,
    size: "1.8 GB",
    openedPlayableSlugs: "self",
  }),
  {
    slug: "sopranos-failed-extraction",
    url: sourceUrl(
      `TV%20Shows/${encodeURIComponent("The Sopranos (1999) - S01E01 - Pilot - 1080p Blu-ray HEVC.mkv")}`
    ),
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
    filename: "Oppenheimer (2023) - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 2,
    size: "21.3 GB",
    expiry: seedTime + 8 * DAY_MS,
  }),
  docsMediaFixture({
    slug: "dark-knight-2008",
    title: "The Dark Knight",
    filename: "The Dark Knight (2008) - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 2,
    size: "11.2 GB",
  }),
  docsMediaFixture({
    slug: "chernobyl-s01e01",
    title: "Chernobyl",
    filename: "Chernobyl (2019) - S01E01 - 1080p Blu-ray HEVC.mkv",
    daysAgo: 2,
    size: "2.0 GB",
  }),
  docsMediaFixture({
    slug: "pulp-fiction-1994",
    title: "Pulp Fiction",
    filename: "Pulp Fiction (1994) - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 2,
    size: "8.2 GB",
  }),
  docsMediaFixture({
    slug: "green-mile-1999",
    title: "The Green Mile",
    filename: "The Green Mile (1999) - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 2,
    size: "7.4 GB",
  }),
  docsMediaFixture({
    slug: "hunter-x-hunter-s01e01",
    title: "Hunter x Hunter",
    filename:
      "Hunter x Hunter (2011) - S01E01 - Departure - 1080p Blu-ray HEVC.mkv",
    daysAgo: 2,
    size: "1.2 GB",
  }),
  docsMediaFixture({
    slug: "interstellar-2014",
    title: "Interstellar",
    filename: "Interstellar (2014) - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 2,
    size: "12.6 GB",
  }),
  docsMediaFixture({
    slug: "paperman-2012",
    title: "Paperman",
    filename: "Paperman (2012) - 1080p Blu-ray HEVC.mkv",
    daysAgo: 2,
    size: "310 MB",
  }),
  docsMediaFixture({
    slug: "planet-earth-ii-s01e01",
    title: "Planet Earth II",
    filename:
      "Planet Earth II (2016) - S01E01 - Islands - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 4,
    size: "4.8 GB",
  }),
  docsMediaFixture({
    slug: "severance-s02e03",
    title: "Severance",
    filename:
      "Severance (2022) - S02E03 - Who Is Alive? - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 4,
    size: "2.4 GB",
    expiry: seedTime + 3 * DAY_MS + 5 * HOUR_MS + 30 * MINUTE_MS,
  }),
  docsMediaFixture({
    slug: "the-prestige-2006",
    title: "The Prestige",
    filename: "The Prestige (2006) - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 4,
    size: "11.7 GB",
  }),
  docsMediaFixture({
    slug: "the-wire-s01e01",
    title: "The Wire",
    filename: "The Wire (2002) - S01E01 - The Target - 1080p Blu-ray HEVC.mkv",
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
          ...createEpisodeNodes(
            {
              name: "Frieren Beyond Journey's End",
              year: 2023,
              slug: "frieren",
            },
            "01",
            [
              {
                episode: "01",
                title: "The End of the Journey",
                size: "1.4 GB",
              },
              {
                episode: "02",
                title: "It Would Be Embarrassing When We Ran Into Each Other",
                size: "1.3 GB",
              },
              { episode: "03", title: "Killing Magic", size: "1.4 GB" },
              {
                episode: "04",
                title: "The Land Where the Soul Sleeps",
                size: "1.3 GB",
              },
              {
                episode: "05",
                title:
                  "A Real Hero, a True Hero, Such Things Don't Exist, and I Refuse to Accept It",
                size: "1.4 GB",
              },
              {
                episode: "06",
                title: "The Village of the Dead",
                size: "1.3 GB",
              },
              {
                episode: "07",
                title: "Like Any Ordinary Murderer",
                size: "1.4 GB",
              },
              { episode: "08", title: "Frieren the Slayer", size: "1.3 GB" },
              { episode: "09", title: "Aura the Guillotine", size: "1.4 GB" },
              { episode: "10", title: "A Powerful Mage", size: "1.3 GB" },
              {
                episode: "11",
                title: "Winter in the Northern Lands",
                size: "1.4 GB",
              },
              { episode: "12", title: "A Real Hero", size: "1.3 GB" },
            ]
          ),
        ]),
      ]),
    ],
  },
  docsMediaFixture({
    slug: "godfather-part-two-1974-expired",
    title: "The Godfather Part II",
    filename: "The Godfather Part II (1974) - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 10,
    size: "10.4 GB",
    expiry: seedTime - MINUTE_MS,
  }),
  docsMediaFixture({
    slug: "lord-of-the-rings-return-of-the-king-2003",
    title: "The Lord of the Rings: The Return of the King",
    filename:
      "The Lord of the Rings The Return of the King (2003) - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 10,
    size: "15.3 GB",
  }),
  docsMediaFixture({
    slug: "schindlers-list-1993",
    title: "Schindler's List",
    filename: "Schindler's List (1993) - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 10,
    size: "11.0 GB",
  }),
  docsMediaFixture({
    slug: "lord-of-the-rings-fellowship-2001",
    title: "The Lord of the Rings: The Fellowship of the Ring",
    filename:
      "The Lord of the Rings The Fellowship of the Ring (2001) - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 10,
    size: "14.8 GB",
  }),
  docsMediaFixture({
    slug: "band-of-brothers-s01e01",
    title: "Band of Brothers",
    filename:
      "Band of Brothers (2001) - S01E01 - Currahee - 2160p Blu-ray HEVC HDR10.mkv",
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
          ...createEpisodeNodes(
            { name: "Severance", year: 2022, slug: "severance" },
            "01",
            [
              { episode: "01", title: "Good News About Hell", size: "2.2 GB" },
              { episode: "02", title: "Half Loop", size: "2.3 GB" },
              { episode: "03", title: "In Perpetuity", size: "2.1 GB" },
              { episode: "04", title: "The You You Are", size: "2.2 GB" },
              {
                episode: "05",
                title: "The Grim Barbarity of Optics and Design",
                size: "2.4 GB",
              },
              {
                episode: "06",
                title: "Hide and Seek",
                size: "2.3 GB",
                expiry: seedTime + 2 * DAY_MS,
              },
            ]
          ),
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
          ...createEpisodeNodes(
            {
              name: "When Life Gives You Tangerines",
              year: 2025,
              slug: "when-life-gives-you-tangerines",
            },
            "01",
            [
              { episode: "01", title: "Episode 1", size: "1.3 GB" },
              { episode: "02", title: "Episode 2", size: "1.2 GB" },
              { episode: "05", title: "Episode 5", size: "1.3 GB" },
              { episode: "06", title: "Episode 6", size: "1.2 GB" },
            ]
          ),
          playableNode({
            key: "tangerines-s01e03e04",
            label:
              "When Life Gives You Tangerines (2025) - S01E03-E04 - 1080p Blu-ray HEVC.mkv",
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
          ...createEpisodeNodes(
            { name: "Breaking Bad", year: 2008, slug: "breaking-bad" },
            "01",
            [
              { episode: "01", title: "Pilot", size: "1.8 GB" },
              { episode: "02", title: "Cat's in the Bag...", size: "1.7 GB" },
              {
                episode: "03",
                title: "...And the Bag's in the River",
                size: "1.7 GB",
              },
              { episode: "04", title: "Cancer Man", size: "1.8 GB" },
              { episode: "05", title: "Gray Matter", size: "1.7 GB" },
              {
                episode: "06",
                title: "Crazy Handful of Nothin'",
                size: "1.8 GB",
              },
              {
                episode: "07",
                title: "A No-Rough-Stuff-Type Deal",
                size: "1.9 GB",
              },
            ]
          ),
        ]),
        groupNode("breaking-bad-specials", "Specials", [
          playableNode({
            key: "breaking-bad-s00e01",
            label:
              "Breaking Bad (2008) - S00E01 - Original Minisode: Wedding Day - 1080p Blu-ray HEVC.mkv",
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
            label:
              "The Last of Us (2023) - S01E01 - When You're Lost in the Darkness - 2160p Blu-ray HEVC HDR10.mkv",
            url: playableUrl("the-last-of-us-s01e01"),
            size: "5.8 GB",
          }),
          playableNode({
            key: "the-last-of-us-s01e02",
            label:
              "The Last of Us (2023) - S01E02 - Infected - 2160p Blu-ray HEVC HDR10.mkv",
            url: playableUrl("the-last-of-us-s01e02"),
            size: "5.2 GB",
          }),
          playableNode({
            key: "the-last-of-us-s01e03",
            label:
              "The Last of Us (2023) - S01E03 - Long, Long Time - 2160p Blu-ray HEVC HDR10.mkv",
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
        label:
          "Everything Everywhere All at Once (2022) - 2160p Blu-ray HEVC HDR10.mkv",
        url: playableUrl("everything-everywhere-all-at-once-2022"),
        size: "11.9 GB",
      }),
      playableNode({
        key: "downloads-whiplash",
        label: "Whiplash (2014) - 1080p Blu-ray AVC.mkv",
        url: playableUrl("whiplash-2014"),
        size: "2.6 GB",
      }),
      playableNode({
        key: "downloads-succession-s04e01",
        label:
          "Succession (2018) - S04E01 - The Munsters - 1080p WEB-DL H.264.mkv",
        url: playableUrl("succession-s04e01"),
        size: "1.5 GB",
      }),
    ],
  },
  docsMediaFixture({
    slug: "the-office-us-s01e01",
    title: "The Office (US)",
    filename: "The Office (2005) - S01E01 - Pilot - 1080p Blu-ray HEVC.mkv",
    daysAgo: 7,
    size: "1.1 GB",
  }),
  docsMediaFixture({
    slug: "the-office-uk-s01e01",
    title: "The Office (UK)",
    filename: "The Office (2001) - S01E01 - Downsize - 1080p Blu-ray HEVC.mkv",
    daysAgo: 7,
    size: "740 MB",
  }),
  docsMediaFixture({
    slug: "parasite-2019",
    title: "Parasite",
    filename: "기생충 (2019) - 2160p Blu-ray HEVC HDR10.mkv",
    daysAgo: 8,
    size: "6.8 GB",
  }),
  {
    slug: "mr-robot-failed-extraction",
    url: sourceUrl(
      `TV%20Shows/${encodeURIComponent("Mr. Robot (2015) - S01E01 - eps1.0_hellofriend.mkv - 1080p Blu-ray HEVC.mkv")}`
    ),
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
    filename:
      "Blade Runner 2049 (2017) - 2160p Blu-ray HEVC TrueHD 7.1 Atmos.mkv",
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
    playback: { openedUrls: [], resolvedMirrors: {} },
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
