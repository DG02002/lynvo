import { describe, expect, it } from "vitest"
import { getFolderCollectionMembers } from "~shared/folder-media-identity"

import {
  getGalleryGroups,
  getSharedSeasonIdentity,
} from "~/features/links/media-artwork/gallery-grouping"
import type { ExtractedLink, LinkListItem } from "~/features/links/types"

import { MEDIA_ARTWORK_COLLECTION_MEMBER_LIMIT } from "../../shared/api-contracts"

const createItem = (
  url: string,
  title: string,
  timestamp: number
): LinkListItem => ({
  kind: "saved",
  id: url,
  url,
  timestamp,
  title,
  metadata: {
    schemaVersion: 3,
    source: {},
    extraction: { extractedLinks: [] },
    playback: { openedUrls: [] },
  },
})

const createEpisodeItem = (
  url: string,
  title: string,
  timestamp: number,
  extractedLinks: LinkListItem["metadata"]["extraction"]["extractedLinks"]
): LinkListItem => ({
  ...createItem(url, title, timestamp),
  metadata: {
    schemaVersion: 3,
    source: {},
    extraction: { extractedLinks },
    playback: { openedUrls: [] },
  },
})

describe("getGalleryGroups", () => {
  it("merges movie variants of the same title into one group", () => {
    const groups = getGalleryGroups([
      createItem(
        "https://example.com/sample-man-720",
        "Sample.Man.720p.WEB-DL.mkv",
        2_000
      ),
      createItem(
        "https://example.com/sample-man-1080",
        "Sample.Man.2008.1080p.BluRay.mkv",
        1_000
      ),
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.displayTitle).toBe("Sample Man (2008)")
    expect(groups[0]?.items.map((item) => item.url)).toEqual([
      "https://example.com/sample-man-720",
      "https://example.com/sample-man-1080",
    ])
    expect(groups[0]?.artworkRequest).toEqual({
      mediaKind: "movie",
      title: "Sample Man",
      year: 2008,
    })
  })

  it("merges episodes of the same show into one TV group", () => {
    const groups = getGalleryGroups([
      createItem(
        "https://example.com/st-e01",
        "Sample.Things.S01E01.720p.mkv",
        2_000
      ),
      createItem(
        "https://example.com/st-e02",
        "Sample.Things.S01E02.1080p.mkv",
        1_000
      ),
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.displayTitle).toBe("Sample Things S01")
    expect(groups[0]?.artworkRequest).toEqual({
      mediaKind: "tv",
      title: "Sample Things",
      seasonNumber: 1,
    })
  })

  it("keeps episodes of different seasons in separate groups", () => {
    const groups = getGalleryGroups([
      createItem(
        "https://example.com/st-s01e01",
        "Show.S01E01.720p.mkv",
        3_000
      ),
      createItem(
        "https://example.com/st-s02e01",
        "Show.S02E01.1080p.mkv",
        2_000
      ),
      createItem(
        "https://example.com/st-s01e02",
        "Show.S01E02.1080p.mkv",
        1_000
      ),
    ])

    expect(groups).toHaveLength(2)
    expect(groups.map((group) => group.displayTitle)).toEqual([
      "Show S01",
      "Show S02",
    ])
    expect(groups[0]?.items.map((item) => item.url)).toEqual([
      "https://example.com/st-s01e01",
      "https://example.com/st-s01e02",
    ])
  })

  it("groups the same season when releases repeat the marker or omit an article after as", () => {
    const groups = getGalleryGroups([
      createItem(
        "https://example.com/slime-s04e11",
        "That.Time.I.Got.Reincarnated.as.Slime.S04E11.Milims.Friend.1080p.mkv",
        2_000
      ),
      createItem(
        "https://example.com/slime-s04e07",
        "That.Time.I.Got.Reincarnated.as.a.Slime.Season.4.S04E07.Episode.79.The.True.Mastermind.1080p.mkv",
        1_000
      ),
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.items).toHaveLength(2)
    expect(groups[0]?.displayTitle).toBe(
      "That Time I Got Reincarnated as a Slime S04"
    )
    expect(groups[0]?.artworkRequest).toMatchObject({
      mediaKind: "tv",
      title: "That Time I Got Reincarnated as a Slime",
      seasonNumber: 4,
    })
  })

  it("keeps same-title releases with conflicting years apart", () => {
    const groups = getGalleryGroups([
      createItem(
        "https://example.com/feature-2021",
        "Feature.2021.1080p.mkv",
        2_000
      ),
      createItem(
        "https://example.com/feature-1984",
        "Feature.1984.720p.mkv",
        1_000
      ),
    ])

    expect(groups).toHaveLength(2)
    expect(groups.map((group) => group.displayTitle)).toEqual([
      "Feature (2021)",
      "Feature (1984)",
    ])
  })

  it("keeps same-title shows with conflicting years apart", () => {
    const groups = getGalleryGroups([
      createItem(
        "https://example.com/sample-piece-1999",
        "Sample.Piece.S01E01.1999.mkv",
        2_000
      ),
      createItem(
        "https://example.com/sample-piece-2023",
        "Sample.Piece.2023.S01E01.mkv",
        1_000
      ),
    ])

    expect(groups).toHaveLength(2)
  })

  it("merges a saved show container with a direct episode save", () => {
    const episodeLabel = "Legend.of.Vox.Machina.S04E01.One.Year.Later.1080p.mkv"
    const groups = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/vox-container",
        "The Legend of Vox Machina (2022)",
        2_000,
        [
          {
            nodeKey: "quality",
            label: "AVC 1080p WEB-DL H264",
            type: "folder",
            mediaNodeKind: "group",
            children: [
              {
                nodeKey: "episode",
                url: "https://example.com/vox-container/episode",
                label: episodeLabel,
                type: "file",
                mediaNodeKind: "resolvable",
              },
            ],
          },
        ]
      ),
      createEpisodeItem(
        "https://example.com/vox-episode",
        "The Legend of Vox Machina (2022)",
        1_000,
        [
          {
            nodeKey: "episode",
            url: "https://example.com/vox-episode/media",
            label: episodeLabel,
            type: "file",
            mediaNodeKind: "playable",
          },
        ]
      ),
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.items.map((item) => item.url)).toEqual([
      "https://example.com/vox-container",
      "https://example.com/vox-episode",
    ])
  })

  it("uses a compatible saved title for a mirror-resolvable container", () => {
    const groups = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/vox-mirror",
        "The Legend of Vox Machina (2022)",
        2_000,
        [
          {
            nodeKey: "episode",
            url: "https://example.com/vox-mirror/media",
            label: "Legend.of.Vox.Machina.S04E01.One.Year.Later.1080p.mkv",
            type: "folder",
            mediaNodeKind: "resolvable",
            resolutionKind: "mirrors",
          },
        ]
      ),
    ])

    expect(groups[0]?.displayTitle).toBe("The Legend of Vox Machina (2022) S04")
    expect(groups[0]?.artworkRequest).toEqual({
      mediaKind: "tv",
      title: "The Legend of Vox Machina",
      year: 2022,
      seasonNumber: 4,
    })
  })

  it("keeps a movie identity when only the saved article differs", () => {
    const groups = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/movie-container",
        "The Sample Movie",
        2_000,
        [
          {
            nodeKey: "quality",
            label: "1080p WEB-DL",
            type: "folder",
            mediaNodeKind: "group",
            children: [
              {
                nodeKey: "movie",
                url: "https://example.com/movie-container/media",
                label: "Sample.Movie.2021.1080p.mkv",
                type: "file",
                mediaNodeKind: "resolvable",
              },
            ],
          },
        ]
      ),
    ])

    expect(groups[0]?.displayTitle).toBe("Sample Movie (2021)")
    expect(groups[0]?.artworkRequest).toEqual({
      mediaKind: "movie",
      title: "Sample Movie",
      year: 2021,
    })
  })

  it("keeps a movie year when the saved title conflicts", () => {
    const groups = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/movie-year-container",
        "Sample Movie (2022)",
        2_000,
        [
          {
            nodeKey: "quality",
            label: "1080p WEB-DL",
            type: "folder",
            mediaNodeKind: "group",
            children: [
              {
                nodeKey: "movie",
                url: "https://example.com/movie-year-container/media",
                label: "Sample.Movie.2021.1080p.mkv",
                type: "file",
                mediaNodeKind: "resolvable",
              },
            ],
          },
        ]
      ),
    ])

    expect(groups[0]?.displayTitle).toBe("Sample Movie (2021)")
    expect(groups[0]?.artworkRequest).toEqual({
      mediaKind: "movie",
      title: "Sample Movie",
      year: 2021,
    })
  })

  it("keeps unrecognizable labels as single-item groups without artwork", () => {
    const groups = getGalleryGroups([
      createItem("https://example.com/random", "file", 2_000),
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.displayTitle).toBe("file")
    expect(groups[0]?.artworkRequest).toBeUndefined()
  })

  it("ignores quality-tag descendants without a year when identifying a group", () => {
    const groups = getGalleryGroups([
      {
        ...createItem(
          "https://mirror.sample-site.cl/feature-2026-hindi-line-v2-hdtc-full-movie/",
          "Feature (2026) V2 HQ-HDTC [Hindi] (LiNE) 1080p 720p & 480p Multi Audio [x264/HEVC] | Full Movie",
          2_000
        ),
        metadata: {
          schemaVersion: 3,
          source: {},
          extraction: {
            extractedLinks: [
              {
                nodeKey: "0:resolvable:samplecdn-1",
                url: "https://example.com/480p",
                label: "480p⚡",
                type: "folder",
                size: "820MB",
                mediaNodeKind: "resolvable",
              },
              {
                nodeKey: "5:resolvable:sampledrive-6",
                url: "https://example.com/hq-rip",
                label: "HQ-Rip 1080p",
                type: "folder",
                size: "10.5GB",
                mediaNodeKind: "resolvable",
              },
            ],
          },
          playback: { openedUrls: [] },
        },
      },
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.displayTitle).toBe("Feature (2026)")
    expect(groups[0]?.artworkRequest).toEqual({
      mediaKind: "movie",
      title: "Feature",
      year: 2026,
    })
  })

  it("ignores resolved link descendants when identifying a group", () => {
    const groups = getGalleryGroups([
      {
        ...createItem(
          "https://mirror.sample-site.cl/feature-2026-hindi-line-v2-hdtc-full-movie/",
          "Feature (2026) V2 HQ-HDTC [Hindi] (LiNE) 1080p 720p & 480p Multi Audio [x264/HEVC] | Full Movie",
          2_000
        ),
        metadata: {
          schemaVersion: 3,
          source: {},
          extraction: {
            extractedLinks: [
              {
                nodeKey: "0:resolvable:samplecdn-1",
                url: "https://example.com/480p",
                label: "480p⚡",
                type: "folder",
                size: "820MB",
                mediaNodeKind: "resolvable",
                resolutionKind: "mirrors",
              },
              {
                nodeKey: "2:resolvable:samplemount-3",
                url: "https://example.com/720p-x264",
                label: "720p x264",
                type: "folder",
                childrenResolved: true,
                children: [
                  {
                    nodeKey: "0:resolvable:samplecloud-1",
                    url: "https://example.com/direct",
                    label: "Direct",
                    type: "folder",
                    mediaNodeKind: "resolvable",
                    resolutionKind: "mirrors",
                  },
                  {
                    nodeKey: "1:resolvable:sampledrive-2",
                    url: "https://example.com/drive",
                    label: "Drive",
                    type: "folder",
                    mediaNodeKind: "resolvable",
                    resolutionKind: "mirrors",
                  },
                ],
                mediaNodeKind: "resolvable",
                resolutionKind: "folder",
              },
            ],
          },
          playback: { openedUrls: [] },
        },
      },
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.displayTitle).toBe("Feature (2026)")
    expect(groups[0]?.items).toHaveLength(1)
  })

  it("derives a tv identity from extracted children for show containers", () => {
    const groups = getGalleryGroups([
      {
        ...createItem("https://example.com/warden", "Warden (2022)", 2_000),
        metadata: {
          schemaVersion: 3,
          source: {},
          extraction: {
            extractedLinks: [
              {
                nodeKey: "0:group:folder-S01",
                label: "Season 1",
                type: "folder",
                mediaNodeKind: "group",
                children: [
                  {
                    nodeKey: "0.0:group:quality",
                    label: "2160p HDR BluRay REMUX H.265",
                    type: "folder",
                    mediaNodeKind: "group",
                    children: [
                      {
                        nodeKey: "0.0.0:resolvable:e1",
                        url: "https://example.com/e1",
                        label:
                          "Warden S01E01 UHD BluRay 2160p REMUX HDR HEVC.mkv",
                        type: "file",
                        mediaNodeKind: "resolvable",
                      },
                    ],
                  },
                ],
              },
            ],
          },
          playback: { openedUrls: [] },
        },
      },
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.displayTitle).toBe("Warden (2022) S01")
    expect(groups[0]?.artworkRequest).toEqual({
      mediaKind: "tv",
      title: "Warden",
      year: 2022,
      seasonNumber: 1,
    })
  })

  it("uses the exact show poster for a folder with multiple seasons and specials", () => {
    const groups = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/breaking-bad/",
        "Breaking Bad",
        2_000,
        [
          {
            nodeKey: "show",
            label: "Breaking Bad",
            type: "folder",
            mediaNodeKind: "group",
            children: [
              {
                nodeKey: "season-1",
                label: "Season 01",
                type: "folder",
                mediaNodeKind: "group",
                children: [
                  {
                    nodeKey: "episode-1",
                    label: "Breaking Bad (2008) - S01E01 - Pilot - 1080p.mkv",
                    type: "file",
                    mediaNodeKind: "playable",
                  },
                ],
              },
              {
                nodeKey: "specials",
                label: "Specials",
                type: "folder",
                mediaNodeKind: "group",
                children: [
                  {
                    nodeKey: "special-1",
                    label:
                      "Breaking Bad (2008) - S00E01 - Wedding Day - 1080p.mkv",
                    type: "file",
                    mediaNodeKind: "playable",
                  },
                ],
              },
            ],
          },
        ]
      ),
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.displayTitle).toBe("Breaking Bad")
    expect(groups[0]?.artworkRequest).toEqual({
      mediaKind: "tv",
      title: "Breaking Bad",
      year: 2008,
      requireExactTitleMatch: true,
    })
  })

  it("keeps a mixed container as its own group titled by its name", () => {
    const groups = getGalleryGroups([
      {
        ...createItem(
          "https://example.com/oya-team-2026/",
          "OYA-TEAM 2026",
          2_000
        ),
        metadata: {
          schemaVersion: 3,
          source: {},
          extraction: {
            extractedLinks: [
              {
                nodeKey: "0:resolvable:dangers",
                url: "https://example.com/dangers",
                label:
                  "[ToonsHub].The.Dangers.in.My.Heart.S02.1080p.AMZN.WEB-DL.DDP2.0.H.264.Dual.Audio.English-Sub.[BATCH].zip",
                type: "file",
                mediaNodeKind: "resolvable",
              },
              {
                nodeKey: "1:resolvable:antman",
                url: "https://example.com/antman",
                label:
                  "Ant-Man.and.the.Wasp.2018.1080p.BluRay.x265.HEVC.10bit.AAC.7.1.Tigole.mkv",
                type: "file",
                mediaNodeKind: "resolvable",
              },
              {
                nodeKey: "2:group:mentalist-s03",
                label:
                  "The Mentalist (2008) Season 3 S03 (1080p AMZN WEB-DL x265 HEVC 10bit EAC3 6.0 RZeroX) [QxR]",
                type: "folder",
                mediaNodeKind: "group",
                children: [
                  {
                    nodeKey: "2.0:resolvable:s03e01",
                    url: "https://example.com/s03e01",
                    label:
                      "The Mentalist (2008) - S03E01 - Red Sky at Night (1080p AMZN WEB-DL x265 RZeroX).mkv",
                    type: "file",
                    mediaNodeKind: "resolvable",
                  },
                ],
              },
              {
                nodeKey: "3:group:tigers",
                label: "tigers",
                type: "folder",
                mediaNodeKind: "group",
                children: [],
              },
            ],
          },
          playback: { openedUrls: [] },
        },
      },
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.displayTitle).toBe("OYA-TEAM 2026")
    expect(groups[0]?.artworkRequest).toBeUndefined()
    expect(groups[0]?.items).toHaveLength(1)
  })

  it("keeps multi-season containers as groups", () => {
    const groups = getGalleryGroups([
      {
        ...createItem(
          "https://example.com/mentalist-complete/",
          "The Mentalist Complete",
          2_000
        ),
        metadata: {
          schemaVersion: 3,
          source: {},
          extraction: {
            extractedLinks: [
              {
                nodeKey: "0:group:s02",
                label: "The Mentalist Season 2 S02",
                type: "folder",
                mediaNodeKind: "group",
                children: [
                  {
                    nodeKey: "0.0:resolvable:e1",
                    url: "https://example.com/s02e01",
                    label: "The.Mentalist.S02E01.1080p.mkv",
                    type: "file",
                    mediaNodeKind: "resolvable",
                  },
                ],
              },
              {
                nodeKey: "1:group:s03",
                label: "The Mentalist Season 3 S03",
                type: "folder",
                mediaNodeKind: "group",
                children: [
                  {
                    nodeKey: "1.0:resolvable:e1",
                    url: "https://example.com/s03e01",
                    label: "The.Mentalist.S03E01.1080p.mkv",
                    type: "file",
                    mediaNodeKind: "resolvable",
                  },
                ],
              },
            ],
          },
          playback: { openedUrls: [] },
        },
      },
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.displayTitle).toBe("The Mentalist Complete")
    expect(groups[0]?.artworkRequest).toBeUndefined()
  })

  it("keeps the saved title year when extracted episodes identify a show", () => {
    const groups = getGalleryGroups([
      {
        ...createItem(
          "https://sample-hd.example/show-series-164/",
          "Sample Show (2015)",
          2_000
        ),
        metadata: {
          schemaVersion: 3,
          source: { pageTitle: "Sample Show (2015)" },
          extraction: {
            extractedLinks: [
              {
                label: "Season 1",
                type: "folder",
                mediaNodeKind: "group",
                children: [
                  {
                    label: "AVC 1080p WEB-DL H264",
                    type: "folder",
                    mediaNodeKind: "group",
                    children: [
                      {
                        label:
                          "Sample.Show.S01E01.1080p.PROV.WEB-DL.DDP2.0.H.264-SampleTag.Com.mkv",
                        type: "folder",
                        mediaNodeKind: "resolvable",
                      },
                    ],
                  },
                ],
              },
            ],
          },
          playback: { openedUrls: [] },
        },
      },
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.artworkRequest).toEqual({
      mediaKind: "tv",
      title: "Sample Show",
      year: 2015,
      seasonNumber: 1,
    })
  })

  it("matches an apostrophe saved title to release filenames that drop it", () => {
    const groups = getGalleryGroups([
      {
        ...createItem(
          "https://sample-hd.example/the-samples-plan-series-632/",
          "The Sample's Plan (2023)",
          2_000
        ),
        metadata: {
          schemaVersion: 3,
          source: { pageTitle: "The Sample's Plan (2023)" },
          extraction: {
            extractedLinks: [
              {
                label: "Season 1",
                type: "folder",
                mediaNodeKind: "group",
                children: [
                  {
                    label: "AVC 1080p WEB-DL",
                    type: "folder",
                    mediaNodeKind: "group",
                    children: [
                      {
                        label:
                          "The.Samples.Plan.S01E01.1080p.WEB-DL.H.264-SampleTag.Com.mkv",
                        type: "folder",
                        mediaNodeKind: "resolvable",
                      },
                    ],
                  },
                ],
              },
              {
                label: "Season 2",
                type: "folder",
                mediaNodeKind: "group",
                children: [
                  {
                    label: "AVC 1080p WEB-DL",
                    type: "folder",
                    mediaNodeKind: "group",
                    children: [
                      {
                        label:
                          "The.Samples.Plan.S02E01.1080p.WEB-DL.H.264-SampleTag.Com.mkv",
                        type: "folder",
                        mediaNodeKind: "resolvable",
                      },
                    ],
                  },
                ],
              },
            ],
          },
          playback: { openedUrls: [] },
        },
      },
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.artworkRequest).toMatchObject({
      mediaKind: "tv",
      title: "The Sample's Plan",
      year: 2023,
    })
    expect(groups[0]?.artworkRequest?.seasonNumber).toBeUndefined()
  })

  it("identifies a show whose sequel-season releases carry matching season numerals", () => {
    const groups = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/overlord/",
        "Overlord (2015)",
        2_000,
        [
          {
            nodeKey: "season-1",
            label: "Season 1",
            type: "folder",
            mediaNodeKind: "group",
            children: [
              {
                nodeKey: "season-1-episode-1",
                label: "Overlord.S01E01.1080p.mkv",
                type: "file",
                mediaNodeKind: "playable",
              },
            ],
          },
          {
            nodeKey: "season-2",
            label: "Season 2",
            type: "folder",
            mediaNodeKind: "group",
            children: [
              {
                nodeKey: "season-2-episode-1",
                label: "Overlord II S02E01.1080p.mkv",
                type: "file",
                mediaNodeKind: "playable",
              },
            ],
          },
          {
            nodeKey: "season-3",
            label: "Season 3",
            type: "folder",
            mediaNodeKind: "group",
            children: [
              {
                nodeKey: "season-3-episode-1",
                label: "Overlord III S03E01.1080p.mkv",
                type: "file",
                mediaNodeKind: "playable",
              },
            ],
          },
          {
            nodeKey: "season-4",
            label: "Season 4",
            type: "folder",
            mediaNodeKind: "group",
            children: [
              {
                nodeKey: "season-4-episode-1",
                label: "OVERLORD IV S04E01.1080p.mkv",
                type: "file",
                mediaNodeKind: "playable",
              },
            ],
          },
        ]
      ),
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.displayTitle).toBe("Overlord (2015)")
    expect(groups[0]?.artworkRequest).toEqual({
      mediaKind: "tv",
      title: "Overlord",
      year: 2015,
      requireExactTitleMatch: true,
    })
  })

  it("keeps a numeral title apart when it does not match the release season", () => {
    const groups = getGalleryGroups([
      createEpisodeItem("https://example.com/rocky/", "Rocky (2010)", 2_000, [
        {
          nodeKey: "season-1-episode-1",
          label: "Rocky.II.S01E01.1080p.mkv",
          type: "file",
          mediaNodeKind: "playable",
        },
      ]),
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.artworkRequest).toMatchObject({
      mediaKind: "tv",
      title: "Rocky II",
      seasonNumber: 1,
    })
  })

  it("still refuses to identify a group whose releases name different titles", () => {
    const groups = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/overlord/",
        "Overlord (2015)",
        2_000,
        [
          {
            nodeKey: "season-1-episode-1",
            label: "Overlord.S01E01.1080p.mkv",
            type: "file",
            mediaNodeKind: "playable",
          },
          {
            nodeKey: "season-2-episode-1",
            label: "Other.Show.II.S02E01.1080p.mkv",
            type: "file",
            mediaNodeKind: "playable",
          },
        ]
      ),
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.artworkRequest).toBeUndefined()
  })

  it("keeps a roman numeral movie title when the release has no season marker", () => {
    const groups = getGalleryGroups([
      createItem("https://example.com/rocky", "Rocky.II.1979.1080p.mkv", 2_000),
    ])

    expect(groups[0]?.artworkRequest).toEqual({
      mediaKind: "movie",
      title: "Rocky II",
      year: 1979,
    })
  })

  it("orders groups by their newest item", () => {
    const groups = getGalleryGroups([
      createItem("https://example.com/old", "Alpha.2017.mkv", 1_000),
      createItem("https://example.com/new", "Beta.2009.mkv", 3_000),
      createItem("https://example.com/mid", "Gamma.1979.mkv", 2_000),
    ])

    expect(groups.map((group) => group.displayTitle)).toEqual([
      "Beta (2009)",
      "Gamma (1979)",
      "Alpha (2017)",
    ])
  })
})

describe("getSharedSeasonIdentity", () => {
  it("identifies a folder whose links are episodes of one season", () => {
    const identity = getSharedSeasonIdentity([
      "Can.This.Love.Be.Translated.S01E02.Episode.2.1080p.NF.WEB-DL.DD+5.1.Atmos.H.265-CPTN5DW.mkv",
      "Can.This.Love.Be.Translated.S01E01.Episode.1.1080p.NF.WEB-DL.DD+5.1.Atmos.H.265-CPTN5DW.mkv",
    ])

    expect(identity).toEqual({
      requestTitle: "Can This Love Be Translated",
      normalizedTitle: "can this love be translated",
      seasonNumber: 1,
      displayTitle: "Can This Love Be Translated S01",
    })
  })

  it("returns undefined when seasons differ", () => {
    const identity = getSharedSeasonIdentity([
      "Sample.Things.S01E01.720p.mkv",
      "Sample.Things.S02E01.720p.mkv",
    ])

    expect(identity).toBeUndefined()
  })

  it("returns undefined when shows differ", () => {
    const identity = getSharedSeasonIdentity([
      "Sample.Things.S01E01.720p.mkv",
      "Other.Things.S01E01.720p.mkv",
    ])

    expect(identity).toBeUndefined()
  })

  it("does not reconcile a saved title when years conflict", () => {
    const identity = getSharedSeasonIdentity(
      ["Sample.Show.2021.S01E01.1080p.mkv"],
      undefined,
      "The Sample Show (2022)"
    )

    expect(identity).toEqual({
      requestTitle: "Sample Show",
      normalizedTitle: "sample show",
      year: 2021,
      seasonNumber: 1,
      displayTitle: "Sample Show (2021) S01",
    })
  })

  it("does not reconcile an incompatible saved title", () => {
    const identity = getSharedSeasonIdentity(
      ["Sample.Show.S01E01.1080p.mkv"],
      undefined,
      "Other Show (2022)"
    )

    expect(identity).toEqual({
      requestTitle: "Sample Show",
      normalizedTitle: "sample show",
      seasonNumber: 1,
      displayTitle: "Sample Show S01",
    })
  })

  it("returns undefined when any link is not an episode", () => {
    const identity = getSharedSeasonIdentity([
      "Sample.Things.S01E01.720p.mkv",
      "Sample.Things.Season.2.1080p.WEB-DL",
    ])

    expect(identity).toBeUndefined()
  })

  it("returns undefined for an empty folder", () => {
    expect(getSharedSeasonIdentity([])).toBeUndefined()
  })

  it("ignores sidecar files when identifying a season folder", () => {
    const identity = getSharedSeasonIdentity([
      "Can.This.Love.Be.Translated.S01E01.1080p.NF.WEB-DL.mkv",
      "Can.This.Love.Be.Translated.S01E01.1080p.NF.WEB-DL.srt",
      "poster.jpg",
      "season.nfo",
    ])

    expect(identity?.displayTitle).toBe("Can This Love Be Translated S01")
  })
})

const fileLink = (label: string): ExtractedLink => ({
  id: label,
  url: `https://example.com/${encodeURIComponent(label)}`,
  label,
  mediaNodeKind: "playable",
  type: "file",
})

const folderLink = (
  label: string,
  children: ExtractedLink[]
): ExtractedLink => ({
  id: label,
  url: `https://example.com/${encodeURIComponent(label)}/`,
  label,
  mediaNodeKind: "group",
  type: "folder",
  childrenResolved: true,
  children,
})

describe("getFolderCollectionMembers", () => {
  it("lists the films of a folder of one franchise in listing order", () => {
    expect(
      getFolderCollectionMembers([
        fileLink(
          "1. Harry Potter and the Philosopher's Stone (2001) 2160p BluRay 4K SDR 10bit HEVC [Org Hindi DD+ 2.0Ch 224Kbps + English AAC 7.1] MSubs.mkv"
        ),
        fileLink("2. Harry Potter and the Chamber of Secrets (2002) 2160p.mkv"),
        fileLink(
          "3. Harry Potter and the Prisoner of Azkaban (2004) 1080p.mkv"
        ),
      ])
    ).toEqual([
      {
        title: "Harry Potter and the Philosopher's Stone",
        year: 2001,
      },
      { title: "Harry Potter and the Chamber of Secrets", year: 2002 },
      { title: "Harry Potter and the Prisoner of Azkaban", year: 2004 },
    ])
  })

  it("collects films nested in subfolders and counts each film once", () => {
    expect(
      getFolderCollectionMembers([
        folderLink("Films", [
          fileLink("Sample Film One (2001) 1080p.mkv"),
          fileLink("Sample Film One (2001) 2160p.mkv"),
        ]),
        folderLink("Sequels", [fileLink("Sample Film Two (2003) 1080p.mkv")]),
      ])
    ).toEqual([
      { title: "Sample Film One", year: 2001 },
      { title: "Sample Film Two", year: 2003 },
    ])
  })

  it("returns undefined when the folder holds a single title", () => {
    expect(
      getFolderCollectionMembers([
        fileLink("Sample Film (2001) 1080p.mkv"),
        fileLink("Sample Film (2001) 2160p.mkv"),
      ])
    ).toBeUndefined()
  })

  it("returns undefined when any confidently parsed descendant is a TV episode", () => {
    expect(
      getFolderCollectionMembers([
        fileLink("Sample Film (2001) 1080p.mkv"),
        fileLink("Sample Film Two (2003) 1080p.mkv"),
        fileLink("Sample.Show.S01E01.1080p.mkv"),
      ])
    ).toBeUndefined()
  })

  it("ignores descendants without a confident parse", () => {
    expect(
      getFolderCollectionMembers([
        fileLink("Sample Film (2001) 1080p.mkv"),
        fileLink("Sample Film Two (2003) 1080p.mkv"),
        fileLink("Sample.Film.Three.1080p.mkv"),
      ])
    ).toEqual([
      { title: "Sample Film", year: 2001 },
      { title: "Sample Film Two", year: 2003 },
    ])
  })

  it("returns undefined when the folder holds more films than one request carries", () => {
    const films = Array.from(
      { length: MEDIA_ARTWORK_COLLECTION_MEMBER_LIMIT + 1 },
      (_, index) => fileLink(`Film Number ${index + 1} (2000) 1080p.mkv`)
    )
    expect(getFolderCollectionMembers(films)).toBeUndefined()
  })

  it("returns undefined for a keyword folder holding a single film", () => {
    expect(
      getFolderCollectionMembers([
        fileLink("Harry Potter and the Philosopher's Stone (2001) 1080p.mkv"),
        fileLink("Harry Potter and the Philosopher's Stone (2001) 2160p.mkv"),
      ])
    ).toBeUndefined()
  })
})

describe("getGalleryGroups collection folders", () => {
  it("gives a folder of several films of one franchise a card asking for its collection", () => {
    const [group] = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/harry-potter-octalogy",
        "Harry Potter Octalogy (2001-2011)",
        1,
        [
          fileLink(
            "1. Harry Potter and the Philosopher's Stone (2001) 2160p.mkv"
          ),
          fileLink(
            "2. Harry Potter and the Chamber of Secrets (2002) 2160p.mkv"
          ),
        ]
      ),
    ])
    expect(group?.artworkRequest).toEqual({
      title: "Harry Potter Octalogy (2001-2011)",
      collectionMembers: [
        { title: "Harry Potter and the Philosopher's Stone", year: 2001 },
        { title: "Harry Potter and the Chamber of Secrets", year: 2002 },
      ],
      collectionQueries: ["harry potter"],
    })
  })

  it("keeps two franchise folders on separate cards with their own requests", () => {
    const groups = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/first",
        "Harry Potter Octalogy",
        2,
        [
          fileLink("Harry Potter and the Philosopher's Stone (2001) 1080p.mkv"),
          fileLink("Harry Potter and the Chamber of Secrets (2002) 1080p.mkv"),
        ]
      ),
      createEpisodeItem(
        "https://example.com/second",
        "Harry Potter Collection",
        1,
        [
          fileLink("Harry Potter and the Prisoner of Azkaban (2004) 1080p.mkv"),
          fileLink("Harry Potter and the Goblet of Fire (2005) 1080p.mkv"),
        ]
      ),
    ])
    expect(groups).toHaveLength(2)
    expect(
      groups.map((group) => group.artworkRequest?.collectionQueries)
    ).toEqual([["harry potter"], ["harry potter"]])
  })

  it("gives a folder of one film no collection request", () => {
    const [group] = getGalleryGroups([
      createEpisodeItem("https://example.com/single", "Sample Film", 1, [
        fileLink("Sample Film (2001) 1080p.mkv"),
        fileLink("Sample Film (2001) 2160p.mkv"),
      ]),
    ])
    expect(group?.artworkRequest?.collectionMembers).toBeUndefined()
  })

  it("gives a show folder of unnamed season folders the whole-show tv request", () => {
    const [group] = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/example-series",
        "Example Series (2023)",
        1,
        [
          folderLink("Season 1", [fileLink("S01E01.mkv")]),
          folderLink("Season 2", [fileLink("Episode 1.mkv")]),
          fileLink("poster.jpg"),
        ]
      ),
    ])
    expect(group?.displayTitle).toBe("Example Series (2023)")
    expect(group?.artworkRequest).toEqual({
      mediaKind: "tv",
      title: "Example Series",
      year: 2023,
      requireExactTitleMatch: true,
    })
    expect(group?.artworkRequest?.seasonNumber).toBeUndefined()
  })

  it("keeps a movie request for a folder with a media file beside its season folders", () => {
    const [group] = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/mixed-folder",
        "Sample Movie (2021)",
        1,
        [folderLink("Season 1", []), fileLink("Sample.Movie.Extras.mkv")]
      ),
    ])
    expect(group?.artworkRequest).toEqual({
      mediaKind: "movie",
      title: "Sample Movie",
      year: 2021,
    })
  })

  it("keeps a movie request for a folder of non-season folders and unrecognized media", () => {
    const [group] = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/extras-folder",
        "Sample Movie (2021)",
        1,
        [
          folderLink("Extras", [fileLink("Behind.The.Scenes.mkv")]),
          fileLink("Sample.Movie.Extras.mkv"),
        ]
      ),
    ])
    expect(group?.artworkRequest).toEqual({
      mediaKind: "movie",
      title: "Sample Movie",
      year: 2021,
    })
  })

  it("gives a show folder of season-named episode files the season's tv request", () => {
    const [group] = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/example-series-episodes",
        "Example Series (2023)",
        1,
        [fileLink("S01E01.mkv"), fileLink("S01E02.mkv"), fileLink("poster.jpg")]
      ),
    ])
    expect(group?.displayTitle).toBe("Example Series (2023) S01")
    expect(group?.artworkRequest).toEqual({
      mediaKind: "tv",
      title: "Example Series",
      year: 2023,
      seasonNumber: 1,
      requireExactTitleMatch: true,
    })
  })

  it("gives a show folder of unnumbered episode files the whole-show tv request", () => {
    const [group] = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/example-series-numbered",
        "Example Series (2023)",
        1,
        [fileLink("Episode 1.mkv"), fileLink("Episode 2.mkv")]
      ),
    ])
    expect(group?.displayTitle).toBe("Example Series (2023)")
    expect(group?.artworkRequest).toEqual({
      mediaKind: "tv",
      title: "Example Series",
      year: 2023,
      requireExactTitleMatch: true,
    })
    expect(group?.artworkRequest?.seasonNumber).toBeUndefined()
  })

  it("gives a show folder of episode files across two seasons the whole-show tv request", () => {
    const [group] = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/example-series-two-seasons",
        "Example Series (2023)",
        1,
        [fileLink("S01E01.mkv"), fileLink("S02E01.mkv")]
      ),
    ])
    expect(group?.artworkRequest).toEqual({
      mediaKind: "tv",
      title: "Example Series",
      year: 2023,
      requireExactTitleMatch: true,
    })
    expect(group?.artworkRequest?.seasonNumber).toBeUndefined()
  })

  it("keeps the movie request when a folder mixes episode files with a film-like file", () => {
    const [group] = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/example-series-bonus",
        "Example Series (2023)",
        1,
        [fileLink("S01E01.mkv"), fileLink("Bonus Feature 2023.mkv")]
      ),
    ])
    expect(group?.artworkRequest?.mediaKind).toBe("movie")
    expect(group?.artworkRequest?.requireExactTitleMatch).toBeUndefined()
  })
})

describe("getGalleryGroups absolute-numbered anime folders", () => {
  it("groups three absolute-numbered episode files of one show into one tv card", () => {
    const groups = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/sample-show-anime",
        "Sample Show",
        1,
        [
          fileLink(
            "[GroupB]_Sample_Show_001_(1920x1080_Blu-ray_FLAC)_[211D2D73].mkv"
          ),
          fileLink(
            "[GroupB]_Sample_Show_002_(1920x1080_Blu-ray_FLAC)_[3F9A0B1C].mkv"
          ),
          fileLink(
            "[GroupB]_Sample_Show_003_(1920x1080_Blu-ray_FLAC)_[7C2E4D90].mkv"
          ),
        ]
      ),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]?.displayTitle).toBe("Sample Show")
    expect(groups[0]?.artworkRequest).toEqual({
      mediaKind: "tv",
      title: "Sample Show",
      year: undefined,
      seasonNumber: undefined,
    })
    expect(groups[0]?.artworkRequest?.seasonNumber).toBeUndefined()
  })

  it("groups dash-numbered episode files with episode names into one tv card", () => {
    const [group] = getGalleryGroups([
      createEpisodeItem(
        "https://example.com/sample-show-dash",
        "Sample Show",
        1,
        [
          fileLink(
            "[GroupA] Sample Show - 001 - Episode Name [720p][WEB-DL].mp4"
          ),
          fileLink(
            "[GroupA] Sample Show - 002 - Another Name [720p][WEB-DL].mp4"
          ),
        ]
      ),
    ])
    expect(group?.artworkRequest).toMatchObject({
      mediaKind: "tv",
      title: "Sample Show",
    })
    expect(group?.artworkRequest?.seasonNumber).toBeUndefined()
  })
})
