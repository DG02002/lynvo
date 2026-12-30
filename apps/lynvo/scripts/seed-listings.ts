import {
  createGroupNode,
  createPageNode,
  createPlayableNode,
  createResolvableNode,
} from "@dg02002/lynvo-plugin-server-protocol"
import type { MediaNode } from "@dg02002/lynvo-plugin-server-protocol"

import { mapNodesToExtractedLinks } from "../app/lib/plugin-server-utils.ts"
import type { LinkFixture } from "./seed-fixtures.ts"

export const SEED_FILE_REPLIES = [
  "video",
  "missing",
  "quota",
  "denied",
  "busy",
  "down",
  "page",
  "slow",
  "rejected",
  "expired",
  "bandwidth",
  "offline",
  "archive",
] as const
type SeedFileReply = (typeof SEED_FILE_REPLIES)[number]

interface SeedListing {
  readonly url: string
  readonly title: string
  readonly daysAgo: number
  readonly pluginId: string
  readonly pluginName: string
  readonly nodes: ReadonlyArray<MediaNode>
}

interface Release {
  readonly folder: string
  readonly filename: string
  readonly megabytes: number
}

interface Quality {
  readonly label: string
  readonly megabytes: number
}

interface SeasonRelease {
  readonly folder: string
  readonly megabytes: number
  readonly getFilename: (episode: string, episodeTitle: string) => string
}

interface Season {
  readonly episodeTitles: ReadonlyArray<string>
  readonly releases: ReadonlyArray<SeasonRelease>
}

interface Title {
  readonly name: string
  readonly year: number
}

interface OfferedServer {
  readonly name: string
  readonly reply: SeedFileReply
  readonly autoPick?: number
}

const FILMS_ORIGIN = "https://films.example.com"
const SERIES_ORIGIN = "https://series.example.com"
const FILE_PATH = "/file/"
const FILE_HOST_NAME = "OrbitCloud"
const EPISODE_HOSTS = [
  { label: "Drive", hostName: "OrbitDrive" },
  { label: "Instant", hostName: "OrbitCDN" },
]
const BACKUP_PATH = "/backup"
const FILE_SERVER_ORIGIN = "http://localhost:8788"
const MEGABYTES_PER_GIGABYTE = 1024

const toSlug = ({ name, year }: Title): string =>
  `${name}-${year}`
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-|-$/g, "")

const toFilename = (name: string): string =>
  name.replaceAll(/[^A-Za-z0-9]+/g, ".").replaceAll(/^\.|\.$/g, "")

const toSize = (megabytes: number): string =>
  megabytes < MEGABYTES_PER_GIGABYTE
    ? `${Math.round(megabytes)} MB`
    : `${(megabytes / MEGABYTES_PER_GIGABYTE).toFixed(2)} GB`

const pad = (value: number): string => String(value).padStart(2, "0")

const fileNode = (
  origin: string,
  file: {
    readonly key: string
    readonly label: string
    readonly megabytes: number
    readonly hostName?: string
  }
): MediaNode =>
  createResolvableNode({
    nodeUrl: `${origin}${FILE_PATH}${file.key}?host=${file.hostName ?? FILE_HOST_NAME}`,
    label: file.label,
    size: toSize(file.megabytes),
    resolutionKind: "mirrors",
    sourceName: file.hostName ?? FILE_HOST_NAME,
  })

const qualityFolders = (
  title: Title,
  seasons: ReadonlyArray<Season>
): ReadonlyArray<MediaNode> =>
  seasons.map(({ episodeTitles, releases }, seasonIndex) => {
    const season = `S${pad(seasonIndex + 1)}`
    return createGroupNode({
      label: `Season ${seasonIndex + 1}`,
      badge: season,
      selectable: false,
      children: releases.map((release, releaseIndex) =>
        createGroupNode({
          label: release.folder,
          badge: `${episodeTitles.length} EP`,
          selectable: true,
          children: episodeTitles.map((episodeTitle, episodeIndex) => {
            const episode = `${season}E${pad(episodeIndex + 1)}`
            return fileNode(SERIES_ORIGIN, {
              key: `${toSlug(title)}-${episode.toLowerCase()}-${releaseIndex}-${episodeIndex}`,
              label: release.getFilename(episode, toFilename(episodeTitle)),
              megabytes: release.megabytes + ((episodeIndex * 37) % 90),
            })
          }),
        })
      ),
    })
  })

const untitledEpisodes = (count: number): ReadonlyArray<string> =>
  Array.from({ length: count }, () => "")

const episodeFolders = (
  title: Title,
  { season, episodeCount }: { season: number; episodeCount: number },
  qualities: ReadonlyArray<Quality>
): ReadonlyArray<MediaNode> => {
  const slug = `${toSlug(title)}-s${pad(season)}`
  const episodes = Array.from({ length: episodeCount }, (_, episodeIndex) => {
    const children = qualities.flatMap(({ label, megabytes }, qualityIndex) =>
      EPISODE_HOSTS.map((host, hostIndex) => {
        const index = qualityIndex * 2 + hostIndex
        return fileNode(SERIES_ORIGIN, {
          key: `${slug}e${pad(episodeIndex + 1)}-${index}-${episodeIndex + index}`,
          label: `${label} – ${host.label}`,
          hostName: host.hostName,
          megabytes: megabytes + ((episodeIndex * 23) % 60),
        })
      })
    )
    return createGroupNode({
      label: `Episode ${episodeIndex + 1}`,
      badge: `${children.length} links`,
      selectable: true,
      children,
    })
  })
  return [
    createGroupNode({
      label: `Season ${season}`,
      badge: `${episodeCount} EP`,
      selectable: false,
      children: [
        createGroupNode({
          label: "Full season packs",
          badge: `${qualities.length} links`,
          selectable: true,
          children: qualities.map(({ label, megabytes }, index) =>
            fileNode(SERIES_ORIGIN, {
              key: `${slug}-pack-${index}`,
              label,
              megabytes: megabytes * episodeCount,
            })
          ),
        }),
        ...episodes,
      ],
    }),
  ]
}

const filmFiles = (
  title: Title,
  releases: ReadonlyArray<Release>
): ReadonlyArray<MediaNode> =>
  releases.map(({ filename, megabytes }, index) =>
    fileNode(FILMS_ORIGIN, {
      key: `${toSlug(title)}-${index}`,
      label: `${toFilename(title.name)}.${title.year}.${filename}`,
      megabytes,
    })
  )

const seriesListing = (
  title: Title,
  { daysAgo, season }: { daysAgo: number; season?: number },
  nodes: ReadonlyArray<MediaNode>
): SeedListing => {
  const seasonPath = season === undefined ? "" : `-season-${season}`
  return {
    url: `${SERIES_ORIGIN}/${toSlug(title)}${seasonPath}/`,
    title:
      season === undefined
        ? `${title.name} (${title.year})`
        : `${title.name} (Season ${season}) [Hindi (DD5.1) & English] 4K 1080p 720p`,
    daysAgo,
    pluginId: "series-shelf",
    pluginName: "Series Shelf",
    nodes,
  }
}

const filmListing = (
  title: Title,
  daysAgo: number,
  releases: ReadonlyArray<Release>
): SeedListing => ({
  url: `${FILMS_ORIGIN}/${toSlug(title)}/`,
  title: `${title.name} (${title.year})`,
  daysAgo,
  pluginId: "film-shelf",
  pluginName: "Film Shelf",
  nodes: filmFiles(title, releases),
})

const STUDY_GROUP = { name: "Study Group", year: 2025 }
const OVERLORD = { name: "Overlord", year: 2015 }
const DEMON_SLAYER = { name: "Demon Slayer: Kimetsu no Yaiba", year: 2019 }
const FALLOUT = { name: "Fallout", year: 2024 }
const MIRZAPUR = { name: "Mirzapur", year: 2018 }

const STUDY_GROUP_SEASONS: ReadonlyArray<Season> = [
  {
    episodeTitles: untitledEpisodes(10),
    releases: [
      { codec: "AVC", filenameCodec: "H.264", megabytes: 2750 },
      { codec: "HEVC", filenameCodec: "H.265", megabytes: 690 },
      { codec: "AV1", filenameCodec: "AV1", megabytes: 530 },
    ].map(({ codec, filenameCodec, megabytes }) => ({
      folder: `${codec} 1080p [DDP 2.0 · Hindi, Korean]`,
      megabytes,
      getFilename: (episode) =>
        `Study.Group.${episode}.1080p.Hindi.DDP2.0-Korean.DDP2.0.${filenameCodec}-Sample.mkv`,
    })),
  },
]

const OVERLORD_TWO_LANGUAGES = "Hindi, Japanese"
const OVERLORD_THREE_LANGUAGES = "Hindi, English, Japanese"

const overlordDiscRelease = (seasonName: string): SeasonRelease => ({
  folder: `AVC 1080p BluRay [5.1 · ${OVERLORD_THREE_LANGUAGES}]`,
  megabytes: 5900,
  getFilename: (episode) =>
    `${seasonName} ${episode} 1080p BluRay AVC x264 [Hindi DDP 2.0 224kbps + English 5.1 + Japanese 2.0] ESub (Sample).mkv`,
})

const OVERLORD_RELEASES: ReadonlyArray<SeasonRelease> = [
  {
    folder: `AVC 1080p [AAC 2.0 · ${OVERLORD_TWO_LANGUAGES}]`,
    megabytes: 720,
    getFilename: (episode) =>
      `Overlord.${episode}.1080p.DUAL.AAC2.0.H.264-Sample.mkv`,
  },
  ...[
    {
      codec: "AVC",
      quality: "1080p",
      audio: "DDP 2.0",
      megabytes: 1480,
    },
    {
      codec: "HEVC",
      quality: "1080p",
      audio: "DDP 2.0",
      megabytes: 610,
    },
    {
      codec: "AVC",
      quality: "720p",
      audio: "DDP 2.0",
      megabytes: 790,
    },
    {
      codec: "HEVC",
      quality: "720p",
      audio: "DDP 2.0",
      megabytes: 340,
    },
    {
      codec: "AVC",
      quality: "1080p",
      audio: "AAC 2.0",
      megabytes: 1410,
    },
    {
      codec: "AVC",
      quality: "720p",
      audio: "AAC 2.0",
      megabytes: 730,
    },
  ].map(({ codec, quality, audio, megabytes }) => ({
    folder: `${codec} ${quality} [${audio} · ${OVERLORD_THREE_LANGUAGES}]`,
    megabytes,
    getFilename: (episode: string, episodeTitle: string) =>
      `Overlord.${episode}.${episodeTitle}.${quality}.MULTi.${audio.replace(" ", "")}.${codec === "AVC" ? "H.264" : "H.265"}-Sample.mkv`,
  })),
]

const OVERLORD_EPISODE_TITLES: ReadonlyArray<ReadonlyArray<string>> = [
  [
    "End and Beginning",
    "Floor Guardians",
    "Battle of Carne Village",
    "Ruler of Death",
    "Two Adventurers",
    "Journey",
    "Wise King of Forest",
    "Twin Swords of Slashing Death",
    "The Dark Warrior",
    "True Vampire",
    "Confusion and Understanding",
    "The Bloody Valkyrie",
    "Player vs Non Player Character",
  ],
  [
    "The Dawn of Despair",
    "Departure",
    "Gathering of Lizardmen",
    "Army of Death",
    "The Freezing God",
    "Those Who Pick Up, Those Who Are Picked Up",
    "Blue Roses",
    "A Boy's Conviction",
    "Soaring Sparks of Fire",
    "Disturbance Begins in the Royal Capital",
    "Jaldabaoth",
    "The Final Battle of the Disturbance",
    "The Ultimate Trump Card",
  ],
  [
    "A Ruler's Melancholy",
    "Carne Village Once More",
    "Enri's Upheaval and Hectic Days",
    "Giant of the East, Demon Snake of the West",
    "Two Leaders",
    "Invitation to Death",
    "Butterfly Entangled in a Spider's Web",
    "A Handful of Hope",
    "War of Words",
    "Preparation for War",
    "Another Battle",
    "Massacre",
    "Player vs Player",
  ],
  [
    "Sorcerous Nation of Ainz Ooal Gown",
    "Re-Estize Kingdom",
    "Baharuth Empire",
    "The Ruler's Conspiracy",
    "In Pursuit of the Land of Dwarves",
    "The Impending Crisis",
    "Frost Dragon Lord",
    "An Unexpected Move",
    "Countdown to Extinction",
    "The Last King",
    "Well Planned Trap",
    "Invasion of the Royal Capital",
    "The Witch of the Falling Kingdom",
  ],
]

const OVERLORD_SEASONS: ReadonlyArray<Season> = [
  { seasonName: "Overlord", isOnDisc: true },
  { seasonName: "Overlord II", isOnDisc: true },
  { seasonName: "Overlord III", isOnDisc: false },
  { seasonName: "OVERLORD IV", isOnDisc: false },
].map(({ seasonName, isOnDisc }, index) => ({
  episodeTitles: OVERLORD_EPISODE_TITLES[index] ?? [],
  releases: [
    {
      folder: `AVC 1080p [DDP 2.0 · ${OVERLORD_TWO_LANGUAGES}]`,
      megabytes: 1390,
      getFilename: (episode) =>
        `${toFilename(seasonName)}.${episode}.1080p.Hindi.DDP2.0-Japanese.DDP2.0.H.264-Sample.mkv`,
    },
    ...(isOnDisc ? [overlordDiscRelease(seasonName)] : []),
    ...OVERLORD_RELEASES,
  ],
}))

const SEASON_QUALITIES: ReadonlyArray<Quality> = [
  { label: "480p x264", megabytes: 190 },
  { label: "720p HEVC", megabytes: 310 },
  { label: "720p x264", megabytes: 430 },
  { label: "1080p HEVC", megabytes: 890 },
  { label: "1080p x264", megabytes: 1650 },
  { label: "4K SDR", megabytes: 6300 },
]

const DEMON_SLAYER_SEASONS: ReadonlyArray<Season> = [26, 18, 11, 8].map(
  (episodeCount) => ({
    episodeTitles: untitledEpisodes(episodeCount),
    releases: [
      { codec: "AVC", quality: "1080p", megabytes: 1020 },
      { codec: "HEVC", quality: "1080p", megabytes: 380 },
      { codec: "AVC", quality: "720p", megabytes: 290 },
    ].map(({ codec, quality, megabytes }) => ({
      folder: `${codec} ${quality} BluRay [AAC 2.0 · Hindi, English, Japanese]`,
      megabytes,
      getFilename: (episode) =>
        `Demon.Slayer.Kimetsu.no.Yaiba.${episode}.${quality}.BluRay.MULTi.AAC2.0.${codec === "AVC" ? "x264" : "10bit.HEVC"}-Sample.mkv`,
    })),
  })
)

const SEED_LISTINGS: ReadonlyArray<SeedListing> = [
  seriesListing(
    OVERLORD,
    { daysAgo: 0 },
    qualityFolders(OVERLORD, OVERLORD_SEASONS)
  ),
  seriesListing(
    STUDY_GROUP,
    { daysAgo: 0 },
    qualityFolders(STUDY_GROUP, STUDY_GROUP_SEASONS)
  ),
  filmListing({ name: "Dune: Part Two", year: 2024 }, 0, [
    {
      folder: "2160p DV",
      filename:
        "2160p.UHD.BluRay.DV.HDR10.HEVC.Hindi.DDP5.1-English.TrueHD.Atmos.7.1.ESub-Sample.mkv",
      megabytes: 77_400,
    },
    {
      folder: "2160p HEVC",
      filename:
        "2160p.BluRay.HDR10.10bit.HEVC.Hindi.DDP5.1-English.DDP5.1.ESub-Sample.mkv",
      megabytes: 21_900,
    },
    {
      folder: "1080p AVC",
      filename: "1080p.BluRay.Hindi.DDP5.1-English.DDP5.1.ESub.x264-Sample.mkv",
      megabytes: 12_300,
    },
    {
      folder: "1080p HEVC",
      filename:
        "1080p.BluRay.10bit.HEVC.Hindi.DDP5.1-English.DDP5.1.ESub-Sample.mkv",
      megabytes: 4300,
    },
    {
      folder: "720p AVC",
      filename: "720p.BluRay.Hindi.AAC-English.AAC.ESub.x264-Sample.mkv",
      megabytes: 1460,
    },
  ]),
  seriesListing(
    FALLOUT,
    { daysAgo: 0, season: 1 },
    episodeFolders(FALLOUT, { season: 1, episodeCount: 8 }, SEASON_QUALITIES)
  ),
  filmListing({ name: "Kalki 2898 AD", year: 2024 }, 1, [
    {
      folder: "2160p",
      filename: "2160p.DV.HDR.Hindi.DDP5.1.Atmos.ESub.HEVC-Sample.mkv",
      megabytes: 18_200,
    },
    {
      folder: "1080p",
      filename: "1080p.Hindi.DDP5.1.ESub.H.264-Sample.mkv",
      megabytes: 6900,
    },
    {
      folder: "720p",
      filename: "720p.Hindi.AAC5.1.ESub.x264-Sample.mkv",
      megabytes: 1650,
    },
    {
      folder: "480p",
      filename: "480p.Hindi.AAC.ESub.x264-Sample.mkv",
      megabytes: 610,
    },
  ]),
  seriesListing(
    DEMON_SLAYER,
    { daysAgo: 1 },
    qualityFolders(DEMON_SLAYER, DEMON_SLAYER_SEASONS)
  ),
  seriesListing(
    MIRZAPUR,
    { daysAgo: 1, season: 3 },
    episodeFolders(
      MIRZAPUR,
      { season: 3, episodeCount: 10 },
      SEASON_QUALITIES.slice(0, 4)
    )
  ),
  filmListing({ name: "Inside Out 2", year: 2024 }, 2, [
    {
      folder: "1080p",
      filename: "1080p.BluRay.Hindi.DDP5.1-English.DDP5.1.ESub.x264-Sample.mkv",
      megabytes: 5200,
    },
    {
      folder: "720p",
      filename: "720p.BluRay.10bit.HEVC.Hindi-English.ESub-Sample.mkv",
      megabytes: 720,
    },
  ]),
]

const SERVER_CASES: ReadonlyArray<ReadonlyArray<OfferedServer>> = [
  [
    { name: "Comet Server [10 Gbps]", reply: "video", autoPick: 1 },
    { name: "Falcon Server", reply: "video", autoPick: 2 },
    { name: "PixelVault", reply: "video", autoPick: 3 },
    { name: "OrbitDrive", reply: "video" },
  ],
  [
    { name: "Falcon Server", reply: "missing", autoPick: 1 },
    { name: "PixelVault", reply: "video", autoPick: 2 },
    { name: "OrbitDrive", reply: "video" },
  ],
  [
    { name: "Comet Server [10 Gbps]", reply: "down", autoPick: 1 },
    { name: "PixelVault", reply: "busy", autoPick: 2 },
    { name: "Atlas Server", reply: "video", autoPick: 3 },
  ],
  [
    { name: "Comet Server [10 Gbps]", reply: "missing", autoPick: 1 },
    { name: "Falcon Server", reply: "page", autoPick: 2 },
    { name: "Atlas Server", reply: "denied", autoPick: 3 },
    { name: "OrbitDrive", reply: "quota" },
  ],
  [
    { name: "Atlas Server", reply: "slow", autoPick: 1 },
    { name: "Falcon Server", reply: "video", autoPick: 2 },
  ],
  [
    { name: "Falcon Server", reply: "rejected", autoPick: 1 },
    { name: "PixelVault", reply: "expired", autoPick: 2 },
    { name: "Atlas Server", reply: "bandwidth", autoPick: 3 },
    { name: "OrbitDrive", reply: "archive" },
    { name: "OrbitCDN", reply: "offline" },
  ],
]
const NESTED_CASE = SERVER_CASES.length
const PAGES_ONLY_CASE = NESTED_CASE + 1
const REMOVED_CASE = PAGES_ONLY_CASE + 1
const CASE_COUNT = REMOVED_CASE + 1

const offerServers = (
  file: string,
  servers: ReadonlyArray<OfferedServer>
): ReadonlyArray<MediaNode> =>
  servers.map(({ name, reply, autoPick }, index) =>
    createPlayableNode({
      label: `Play from ${name}`,
      url: `${FILE_SERVER_ORIGIN}/files/${reply}/${index}/${file}.mkv`,
      autoPick,
    })
  )

export const extractSeedListing = (
  url: string
): ReadonlyArray<MediaNode> | "removed" | undefined => {
  const listing = SEED_LISTINGS.find((candidate) => candidate.url === url)
  if (listing) {
    return listing.nodes
  }
  const { origin, pathname, searchParams } = new URL(url)
  if (!pathname.startsWith(FILE_PATH)) {
    return undefined
  }
  const file = pathname.slice(FILE_PATH.length)
  if (file.endsWith(BACKUP_PATH)) {
    return offerServers(file.replace(BACKUP_PATH, "-backup"), SERVER_CASES[0])
  }
  const hostName = searchParams.get("host") ?? FILE_HOST_NAME
  const hostNames =
    hostName === "OrbitDrive" ? [FILE_HOST_NAME, hostName] : [hostName]
  const pages = [
    ...hostNames.map((name) =>
      createPageNode({
        label: name,
        sourceName: name,
        url: `https://${name.toLowerCase()}.example.com/file/${file}`,
      })
    ),
    createPageNode({
      label: "SwiftUpload",
      url: `${origin}/pages/upload/${file}`,
    }),
    createPageNode({
      label: "Orbit Community",
      url: `${origin}/pages/chat/${file}`,
    }),
  ]
  const serverCase = Number(file.split("-").at(-1)) % CASE_COUNT
  switch (serverCase) {
    case REMOVED_CASE:
      return "removed"
    case PAGES_ONLY_CASE:
      return pages
    case NESTED_CASE:
      return [
        ...offerServers(file, [
          { name: "Falcon Server", reply: "missing", autoPick: 1 },
        ]),
        createResolvableNode({
          label: "MeteorCloud",
          nodeUrl: `${origin}${pathname}${BACKUP_PATH}`,
          resolutionKind: "mirrors",
        }),
        ...pages,
      ]
    default:
      return [...offerServers(file, SERVER_CASES[serverCase]), ...pages]
  }
}

export const createListingFixtures = (): ReadonlyArray<LinkFixture> =>
  SEED_LISTINGS.map(({ url, title, daysAgo, pluginId, pluginName, nodes }) => ({
    slug: url,
    url,
    title,
    daysAgo,
    pluginId,
    pluginName,
    seedPluginServerId: "dev.lynvo.seed.media-index",
    nodes: mapNodesToExtractedLinks(nodes),
  }))
