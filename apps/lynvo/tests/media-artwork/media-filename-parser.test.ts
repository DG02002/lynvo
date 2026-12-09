import { describe, expect, it } from "vitest"
import { parseMediaFilename } from "~shared/media-filename-parser"

describe("parseMediaFilename", () => {
  it("classifies representative movie filenames", () => {
    const cases = [
      {
        filename:
          "Feature (2026) 2160p 10bit HDR10+ DV Store WEB-DL HEVC...mkv",
        title: "Feature",
        year: 2026,
      },
      {
        filename: "Feature-6.2026.1080p.HEVC.HDTC...mkv",
        title: "Feature 6",
        year: 2026,
      },
      {
        filename: "Alpha Runner (1982) Final Cut V2...mkv",
        title: "Alpha Runner",
        year: 1982,
      },
      {
        filename: "Metro.Love.Story.2026.720p...mkv",
        title: "Metro Love Story",
        year: 2026,
      },
      {
        filename: "Alpha & Beta (2024) 1080p...mkv",
        title: "Alpha & Beta",
        year: 2024,
      },
      {
        filename: "Hero - The Dark World (2013) 4K...mkv",
        title: "Hero - The Dark World",
        year: 2013,
      },
      {
        filename: "When Sample Was There 2014 (BD Remux...)",
        title: "When Sample Was There",
        year: 2014,
      },
    ]

    for (const testCase of cases) {
      const candidate = parseMediaFilename(testCase.filename)

      expect(candidate).toMatchObject({
        kind: "movie",
        title: testCase.title,
        year: testCase.year,
      })
    }
  })

  it("reads a leading year in brackets or parentheses", () => {
    expect(parseMediaFilename("[2024] Parasite.mkv")).toMatchObject({
      kind: "movie",
      title: "Parasite",
      year: 2024,
    })
    expect(parseMediaFilename("(2024) Parasite.mkv")).toMatchObject({
      kind: "movie",
      title: "Parasite",
      year: 2024,
    })
  })

  it("classifies representative episode and range filenames", () => {
    expect(
      parseMediaFilename("Sample.The.Series.S04E01.An.Episode.Name...mkv")
    ).toMatchObject({
      kind: "episode",
      title: "Sample The Series",
      seasonNumber: 4,
      episodeNumber: 1,
    })

    expect(parseMediaFilename("High School Sample - S01E01")).toMatchObject({
      kind: "episode",
      title: "High School Sample",
      seasonNumber: 1,
      episodeNumber: 1,
    })

    expect(
      parseMediaFilename("Sample Psycho 100 III (2022) S03E01...mkv")
    ).toMatchObject({
      kind: "episode",
      title: "Sample Psycho 100 III",
      year: 2022,
      seasonNumber: 3,
      episodeNumber: 1,
    })

    expect(
      parseMediaFilename("Sample Shippuden (2007) S06[E129-143]...")
    ).toMatchObject({
      kind: "episode-range",
      title: "Sample Shippuden",
      year: 2007,
      seasonNumber: 6,
      episodeNumber: 129,
      episodeEnd: 143,
    })
  })

  it("recognizes season-only names and folder context", () => {
    expect(parseMediaFilename("Sample no Ko Season 1 BluRay...")).toMatchObject(
      {
        kind: "season",
        title: "Sample no Ko",
        seasonNumber: 1,
      }
    )

    expect(
      parseMediaFilename("[SampleGroup] Sample Show S1 - BD...")
    ).toMatchObject({
      kind: "season",
      title: "Sample Show",
      seasonNumber: 1,
    })

    const folderCandidate = parseMediaFilename(
      "Sample_Adventures_of_Show_2020_S04_720p..."
    )
    expect(folderCandidate).toMatchObject({
      kind: "season",
      title: "Sample Adventures of Show",
      year: 2020,
      seasonNumber: 4,
    })

    expect(
      parseMediaFilename("Episode 02.mkv", "Sample Adventures of Show S04")
    ).toMatchObject({
      kind: "episode",
      title: "Sample Adventures of Show",
      seasonNumber: 4,
      episodeNumber: 2,
    })

    expect(
      parseMediaFilename(
        "Sample Adventures of Show S04E02...mkv",
        "Sample Adventures of Show S04"
      )
    ).toMatchObject({
      kind: "episode",
      title: "Sample Adventures of Show",
      seasonNumber: 4,
      episodeNumber: 2,
    })
  })

  it("supports marker separators and case variants", () => {
    expect(parseMediaFilename("Show Name s04 e01.mkv")).toMatchObject({
      kind: "episode",
      seasonNumber: 4,
      episodeNumber: 1,
    })
    expect(parseMediaFilename("Show Name S04_E01.mkv")).toMatchObject({
      kind: "episode",
      seasonNumber: 4,
      episodeNumber: 1,
    })
    expect(parseMediaFilename("Show Name season 4.mkv")).toMatchObject({
      kind: "season",
      seasonNumber: 4,
    })
    expect(parseMediaFilename("Show Name S4.mkv")).toMatchObject({
      kind: "season",
      seasonNumber: 4,
    })
  })

  it("does not infer episodes from technical or release numbers", () => {
    const technicalCandidate = parseMediaFilename(
      "Show Name 2160p 10bit HDR10+ WEB-DL HEVC 7.1.mkv"
    )
    expect(technicalCandidate.kind).not.toBe("episode")
    expect(technicalCandidate.kind).not.toBe("episode-range")
    expect(technicalCandidate.episodeNumber).toBeUndefined()
    expect(technicalCandidate.seasonNumber).toBeUndefined()

    const releaseCandidate = parseMediaFilename(
      "[Release129] Show Name 1080p 10bit.mkv"
    )
    expect(releaseCandidate.kind).not.toBe("episode")
    expect(releaseCandidate.episodeNumber).toBeUndefined()
  })

  it("returns ambiguous candidates for malformed or repeated markers", () => {
    expect(parseMediaFilename("Show Name S01E.mkv")).toMatchObject({
      kind: "ambiguous",
      rawText: "Show Name S01E.mkv",
    })
    expect(parseMediaFilename("Show Name SxxEyy.mkv")).toMatchObject({
      kind: "ambiguous",
    })
    expect(parseMediaFilename("Show Name S01E01 S01E02.mkv")).toMatchObject({
      kind: "ambiguous",
    })
  })

  it("returns unmatched candidates when there is no useful title signal", () => {
    expect(parseMediaFilename("")).toMatchObject({
      kind: "unknown",
      rawText: "",
    })
    expect(parseMediaFilename("video.mkv")).toMatchObject({
      kind: "unknown",
      rawText: "video.mkv",
    })
    expect(parseMediaFilename("[Group] 1080p.mkv")).toMatchObject({
      kind: "unknown",
    })
  })

  // Golden fixture: the eight real Stranger Things S05 filenames. E04's
  // "Sorcerer" once matched the letter-shaped malformed-marker pattern and
  // poisoned the whole listing.
  it("keeps episode titles containing S-word-E-word spellings parsable", () => {
    const realLabels = [
      "Stranger.Things.S05E01.Chapter.One.The.Crawl.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW.mkv",
      "Stranger.Things.S05E02.Chapter.Two.The.Vanishing.of.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW.mkv",
      "Stranger.Things.S05E03.Chapter.Three.The.Turnbow.Trap.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW.mkv",
      "Stranger.Things.S05E04.Chapter.Four.Sorcerer.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW.mkv",
      "Stranger.Things.S05E05.Chapter.Five.Shock.Jock.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW.mkv",
      "Stranger.Things.S05E06.Chapter.Six.Escape.from.Camazotz.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW.mkv",
      "Stranger.Things.S05E07.Chapter.Seven.The.Bridge.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW.mkv",
      "Stranger.Things.S05E08.Chapter.Eight.The.Rightside.Up.1080p.NF.WEB-DL.Multi.DD+5.1.Atmos.H.265-CPTN5DW.mkv",
    ]
    for (const label of realLabels) {
      expect(parseMediaFilename(label)).toMatchObject({
        kind: "episode",
        seasonNumber: 5,
      })
    }
  })

  it("does not read a release year after the episode marker as the episode title", () => {
    expect(
      parseMediaFilename(
        "Bleach S02E01 2004 1080p Bluray REMUX DTS-HD MA 5.1 -ZR-.mkv"
      )
    ).toMatchObject({
      kind: "episode",
      title: "Bleach",
      year: 2004,
      seasonNumber: 2,
      episodeNumber: 1,
      episodeTitle: undefined,
    })
    expect(
      parseMediaFilename("Bleach S02E01 2004 The Sample Premiere 1080p.mkv")
    ).toMatchObject({
      kind: "episode",
      year: 2004,
      episodeTitle: "The Sample Premiere",
    })
    expect(
      parseMediaFilename("Bleach S02E01 (2004) 1080p Bluray REMUX.mkv")
    ).toMatchObject({
      kind: "episode",
      title: "Bleach",
      year: 2004,
      seasonNumber: 2,
      episodeNumber: 1,
      episodeTitle: undefined,
    })
  })

  it("still flags uppercase letter-shaped placeholder markers as ambiguous", () => {
    expect(parseMediaFilename("Show.S01.SORCERER.WEB-DL.mkv").kind).toBe(
      "ambiguous"
    )
    expect(parseMediaFilename("Show.S01E.ABC.WEB-DL.mkv").kind).toBe(
      "ambiguous"
    )
  })

  it("drops an AKA alternate-title segment before identifying the title", () => {
    expect(
      parseMediaFilename(
        "The Desert Child AKA Lenfant du désert (2026) 2160p.WEB-DL.mkv"
      )
    ).toMatchObject({
      kind: "movie",
      title: "The Desert Child",
      year: 2026,
    })

    expect(
      parseMediaFilename("Metro.Love.Story.AKA.Histoire.de.Metro.2026.720p.mkv")
    ).toMatchObject({
      kind: "movie",
      title: "Metro Love Story",
      year: 2026,
    })

    expect(
      parseMediaFilename("Feature AKA Alternate Title With No Tail.mkv")
    ).toMatchObject({
      kind: "movie",
      title: "Feature",
      year: undefined,
    })
  })

  it("keeps a leading AKA as the title itself", () => {
    expect(parseMediaFilename("AKA 2023 1080p.mkv")).toMatchObject({
      kind: "movie",
      title: "AKA",
      year: 2023,
    })
  })

  it("keeps lowercase aka inside a title untouched", () => {
    expect(parseMediaFilename("Te aka o te mirai (2020).mkv")).toMatchObject({
      kind: "movie",
      title: "Te aka o te mirai",
      year: 2020,
    })
  })

  // Golden corpus: the real-world sample filenames from the artwork bug
  // reports, pinned so regressions in one name surface immediately.
  it("classifies the reported real-world filename corpus", () => {
    const cases = [
      {
        filename: "MobLand.2025.S02E03.1080p.DSNP.WEB-DL.mkv",
        kind: "episode",
        title: "MobLand",
        year: 2025,
        seasonNumber: 2,
        episodeNumber: 3,
      },
      {
        filename: "MobLand (2026) S02E03 1080p.mkv",
        kind: "episode",
        title: "MobLand",
        year: 2026,
        seasonNumber: 2,
        episodeNumber: 3,
      },
      {
        filename:
          "The.Piano.in.a.Factory.AKA.Gang.de.qin.2011.1080p.WEB-DL.mkv",
        kind: "movie",
        title: "The Piano in a Factory",
        year: 2011,
      },
      {
        filename: "Wet Dreams 2 AKA 몽정기 2 2005 1080p.mkv",
        kind: "movie",
        title: "Wet Dreams 2",
        year: 2005,
      },
      {
        filename: "1917 2019 PROPER 2160p.UHD.BluRay.mkv",
        kind: "movie",
        title: "1917",
        year: 2019,
      },
      {
        filename: "Blade Runner 2049 (2017) - 2160p Blu-ray HEVC.mkv",
        kind: "movie",
        title: "Blade Runner 2049",
        year: 2017,
      },
      {
        filename: "Drishyam-3 2026 1080p.WEB-DL.mkv",
        kind: "movie",
        title: "Drishyam 3",
        year: 2026,
      },
      {
        filename: "Inspector.Avinash.S02.COMBINED.1080p.AMZN.WEB-DL.mkv",
        kind: "season",
        title: "Inspector Avinash",
        seasonNumber: 2,
      },
      {
        filename: "Frozen.2010.1080p.BluRay.mkv",
        kind: "movie",
        title: "Frozen",
        year: 2010,
      },
      {
        filename: "The.Avengers.1080p.BluRay.mkv",
        kind: "movie",
        title: "The Avengers",
        year: undefined,
      },
      {
        filename: "KonoSuba Gods Blessing S00E04 OVA 1080p.CR.WEB-DL.mkv",
        kind: "episode",
        title: "KonoSuba Gods Blessing",
        seasonNumber: 0,
        episodeNumber: 4,
      },
      {
        filename: "KonoSuba Gods Blessing S00E06 v2 Red-DDP 1080p.mkv",
        kind: "episode",
        title: "KonoSuba Gods Blessing",
        seasonNumber: 0,
        episodeNumber: 6,
      },
      {
        filename:
          "Tokyo Revengers AKA Tôkyô Ribenjâzu S03 1080p DSNP WEB-DL.mkv",
        kind: "season",
        title: "Tokyo Revengers",
        seasonNumber: 3,
      },
    ]

    for (const { filename, ...expected } of cases) {
      expect(parseMediaFilename(filename)).toMatchObject(expected)
    }
  })

  it("strips uppercase edition tokens from no-year titles but keeps mixed-case title words", () => {
    expect(parseMediaFilename("Feature.PROPER.1080p.WEB-DL.mkv")).toMatchObject(
      {
        kind: "movie",
        title: "Feature",
        year: undefined,
      }
    )
    expect(
      parseMediaFilename("Show.Name.S01E02.REPACK.1080p.mkv")
    ).toMatchObject({
      kind: "episode",
      seasonNumber: 1,
      episodeNumber: 2,
    })
    expect(
      parseMediaFilename("Uncut.Gems.2019.1080p.BluRay.mkv")
    ).toMatchObject({
      kind: "movie",
      title: "Uncut Gems",
      year: 2019,
    })
  })

  it("keeps mixed-case release aliases in titles and strips uppercase aliases without a year", () => {
    expect(
      parseMediaFilename("Multi.Storey.2020.1080p.WEB-DL.mkv")
    ).toMatchObject({
      kind: "movie",
      title: "Multi Storey",
      year: 2020,
    })
    expect(
      parseMediaFilename("Hulu.House.2024.1080p.WEB-DL.mkv")
    ).toMatchObject({
      kind: "movie",
      title: "Hulu House",
      year: 2024,
    })
    expect(parseMediaFilename("The Show MULTI 1080p.mkv")).toMatchObject({
      kind: "movie",
      title: "The Show",
      year: undefined,
    })
  })

  it("strips an explicit matching season name while preserving title numerals", () => {
    const cases = [
      {
        filename: "Overlord.S01E01.1080p.mkv",
        title: "Overlord",
        seasonNumber: 1,
      },
      {
        filename: "Overlord II S02E01 1080p.mkv",
        title: "Overlord",
        seasonNumber: 2,
      },
      {
        filename: "Rocky II S02E01 1080p.mkv",
        title: "Rocky",
        seasonNumber: 2,
      },
      {
        filename: "Overlord Season II S02E01 1080p.mkv",
        title: "Overlord",
        seasonNumber: 2,
      },
      {
        filename: "Overlord.III.S03E01.1080p.mkv",
        title: "Overlord III",
        seasonNumber: 3,
      },
      {
        filename: "OVERLORD.IV.S04E01.1080p.mkv",
        title: "OVERLORD IV",
        seasonNumber: 4,
      },
      {
        filename: "Overlord.2nd.Season.S02E03.mkv",
        title: "Overlord",
        seasonNumber: 2,
      },
    ]
    for (const { filename, title, seasonNumber } of cases) {
      expect(parseMediaFilename(filename)).toMatchObject({
        kind: "episode",
        title,
        normalizedTitle: title.toLocaleLowerCase(),
        seasonNumber,
        confidence: "high",
      })
    }
  })

  it("keeps dot-separated numerals and numerals that do not match the release season", () => {
    expect(parseMediaFilename("Rocky.II.S01E01.1080p.mkv")).toMatchObject({
      kind: "episode",
      title: "Rocky II",
      normalizedTitle: "rocky ii",
      seasonNumber: 1,
    })
    expect(parseMediaFilename("Rocky.II.S02E01.1080p.mkv")).toMatchObject({
      kind: "episode",
      title: "Rocky II",
      normalizedTitle: "rocky ii",
      seasonNumber: 2,
    })
    expect(parseMediaFilename("Show.IV.S02E01.1080p.mkv")).toMatchObject({
      kind: "episode",
      title: "Show IV",
      normalizedTitle: "show iv",
      seasonNumber: 2,
    })
    expect(parseMediaFilename("Lupin.III.S03E01.1080p.mkv")).toMatchObject({
      kind: "episode",
      title: "Lupin III",
      normalizedTitle: "lupin iii",
      seasonNumber: 3,
      episodeNumber: 1,
    })
  })

  it("keeps a roman numeral title on a movie with no season marker", () => {
    expect(parseMediaFilename("Rocky.II.1979.1080p.mkv")).toMatchObject({
      kind: "movie",
      title: "Rocky II",
      normalizedTitle: "rocky ii",
      year: 1979,
    })
  })

  it("drops a leading list index from a numbered movie filename", () => {
    expect(
      parseMediaFilename(
        "1. Harry Potter and the Philosopher's Stone (2001) 2160p BluRay 4K SDR 10bit HEVC [Org Hindi DD+ 2.0Ch 224Kbps + English AAC 7.1] MSubs.mkv"
      )
    ).toMatchObject({
      kind: "movie",
      title: "Harry Potter and the Philosopher's Stone",
      year: 2001,
      confidence: "high",
    })
    expect(
      parseMediaFilename(
        "2. Harry Potter and the Chamber of Secrets (2002) 2160p.mkv"
      )
    ).toMatchObject({
      kind: "movie",
      title: "Harry Potter and the Chamber of Secrets",
      year: 2002,
    })
  })

  it("keeps a number that is part of the title when it has no dot separator", () => {
    expect(parseMediaFilename("1917 (2019) 2160p.mkv")).toMatchObject({
      kind: "movie",
      title: "1917",
      year: 2019,
    })
  })
})

describe("parseMediaFilename bare and absolute episode numbers", () => {
  it("reads a title-less Episode number as an episode of the folder's show", () => {
    expect(
      parseMediaFilename("Episode 1.mkv", "Example Series (2023)")
    ).toMatchObject({
      kind: "episode",
      title: "Example Series",
      year: 2023,
      episodeNumber: 1,
    })
    expect(
      parseMediaFilename("Episode 1.mkv", "Example Series (2023)").seasonNumber
    ).toBeUndefined()
  })

  it("leaves a title-less Episode number without a folder title unknown", () => {
    expect(parseMediaFilename("Episode 1.mkv")).toMatchObject({
      kind: "unknown",
    })
  })

  it("reads a bare SxxEyy filename as an episode of the folder's show", () => {
    expect(
      parseMediaFilename("S01E02.mkv", "Example Series (2023)")
    ).toMatchObject({
      kind: "episode",
      title: "Example Series",
      year: 2023,
      seasonNumber: 1,
      episodeNumber: 2,
    })
  })

  it("reads an anime release with a group tag and absolute number as an episode", () => {
    expect(
      parseMediaFilename(
        "[GroupA] Sample Show - 001 - Episode Name [720p][WEB-DL].mp4"
      )
    ).toMatchObject({
      kind: "episode",
      title: "Sample Show",
      episodeNumber: 1,
      episodeTitle: "Episode Name",
      confidence: "high",
    })
    expect(
      parseMediaFilename(
        "[GroupA] Sample Show - 001 - Episode Name [720p][WEB-DL].mp4"
      ).seasonNumber
    ).toBeUndefined()
  })

  it("reads an ungrouped dash-separated episode with and without a year", () => {
    expect(parseMediaFilename("Sample Show - 01 [720p].mkv")).toMatchObject({
      kind: "episode",
      title: "Sample Show",
      episodeNumber: 1,
      confidence: "medium",
    })
    expect(
      parseMediaFilename("Sample Show (2011) - 01 [BD 720p].mp4")
    ).toMatchObject({
      kind: "episode",
      title: "Sample Show",
      year: 2011,
      episodeNumber: 1,
      confidence: "medium",
    })
  })

  it("reads underscore-separated anime names and skips the resolution in parentheses", () => {
    expect(
      parseMediaFilename(
        "[GroupB]_Sample_Show_001_(1920x1080_Blu-ray_FLAC)_[211D2D73].mkv"
      )
    ).toMatchObject({
      kind: "episode",
      title: "Sample Show",
      episodeNumber: 1,
    })
  })

  it("reads a group tag with no space and a number before the extension", () => {
    expect(parseMediaFilename("[GroupC]Sample Show 01.mkv")).toMatchObject({
      kind: "episode",
      title: "Sample Show",
      episodeNumber: 1,
      confidence: "high",
    })
  })

  it("keeps grouped movies with codec numbers or glued title numbers as movies", () => {
    const cases: Array<{
      filename: string
      title: string
      year?: number
    }> = [
      {
        filename: "[Group] Sample Movie (2020) x264.mkv",
        title: "Sample Movie",
        year: 2020,
      },
      {
        filename: "[Group] Sample Movie 2020 1080p BluRay x264 [AAC].mkv",
        title: "Sample Movie",
        year: 2020,
      },
      {
        filename: "[Group] Sample Movie (2020) H.265 [BD].mkv",
        title: "Sample Movie",
        year: 2020,
      },
      {
        filename: "[Group] Sample Movie (2020) H.264 [BD].mkv",
        title: "Sample Movie",
        year: 2020,
      },
      {
        filename: "[Group] Sample88 [1080p].mkv",
        title: "Sample88",
      },
    ]

    for (const testCase of cases) {
      const candidate = parseMediaFilename(testCase.filename)
      expect(candidate).toMatchObject({
        kind: "movie",
        title: testCase.title,
      })
      if (testCase.year !== undefined) {
        expect(candidate.year).toBe(testCase.year)
      } else {
        expect(candidate.year).toBeUndefined()
      }
    }
  })

  it("takes a parenthesised year as the year, not the episode number", () => {
    expect(
      parseMediaFilename("[GroupD] Sample Show (2011) - 01 [BD 720p 10bit].mp4")
    ).toMatchObject({
      kind: "episode",
      title: "Sample Show",
      year: 2011,
      episodeNumber: 1,
    })
  })

  it("takes a bare year before an EP marker as the year, not the title", () => {
    expect(
      parseMediaFilename(
        "[GroupE] Sample Show 1999 EP01 (DVD 768x576 x264 AAC) [1E552321].mkv"
      )
    ).toMatchObject({
      kind: "episode",
      title: "Sample Show",
      year: 1999,
      episodeNumber: 1,
    })
  })

  it("never reads a resolution as an episode number", () => {
    expect(
      parseMediaFilename("[GroupG] Sample Show 1080 [BD].mkv")
    ).toMatchObject({ kind: "movie" })
    expect(
      parseMediaFilename("[GroupH] Sample Show 720p 01.mkv")
    ).toMatchObject({ kind: "episode", title: "Sample Show", episodeNumber: 1 })
  })

  it("keeps a group-tagged film with a number and a parenthesised year as a movie", () => {
    expect(
      parseMediaFilename("[GroupF] Sample Movie 13 (1995) [1080p].mkv")
    ).toMatchObject({
      kind: "movie",
      title: "Sample Movie 13",
      year: 1995,
    })
  })

  it("keeps a title ending in a number without a group tag a movie", () => {
    expect(parseMediaFilename("Sample Movie 13.mkv")).toMatchObject({
      kind: "movie",
      title: "Sample Movie 13",
    })
  })

  it("keeps a dash-separated release year a movie", () => {
    expect(parseMediaFilename("Sample Movie - 2019.mkv")).toMatchObject({
      kind: "movie",
      title: "Sample Movie",
      year: 2019,
    })
  })

  it("keeps a film with a year in parentheses a movie", () => {
    expect(parseMediaFilename("Example Film (2001).mkv")).toMatchObject({
      kind: "movie",
      title: "Example Film",
      year: 2001,
    })
  })
})
