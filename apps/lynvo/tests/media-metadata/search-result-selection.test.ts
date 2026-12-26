import { describe, expect, it } from "vitest"

import {
  canSearchEpisodesByTitle,
  selectBestSearchResult,
  selectEpisodeByTitle,
} from "../../workers/media-metadata/search-result-selection"

const result = (title: string, providerId: number, year?: number) => ({
  providerId,
  title,
  year,
})

describe("search result selection", () => {
  it("prefers the result whose title matches the query", () => {
    const selected = selectBestSearchResult("Sample Show", [
      result("Quelque chose d'autre", 1),
      result("Sample Show", 64_190, 2015),
    ])
    expect(selected?.providerId).toBe(64_190)
  })

  it("matches mistyped queries within edit-distance tolerance", () => {
    const selected = selectBestSearchResult("Sample Shows 2015", [
      result("Quelque chose d'autre", 1),
      result("Sample Show", 64_190, 2015),
    ])
    expect(selected?.providerId).toBe(64_190)
  })

  it("returns nothing when no result genuinely matches", () => {
    const selected = selectBestSearchResult("Sample Show", [
      result("Quelque chose d'autre", 1),
      result("Some Other Show", 2),
    ])
    expect(selected).toBeUndefined()
  })

  it("keeps year-titled works intact", () => {
    const selected = selectBestSearchResult("2050", [
      result("2050", 12_345, 2001),
    ])
    expect(selected?.providerId).toBe(12_345)
  })

  it("matches apostrophe titles against filename-style queries", () => {
    const tmdbTitle = "KonoSuba: God's Blessing on This Wonderful World!"
    expect(
      selectBestSearchResult("KonoSuba Gods Blessing", [
        result(tmdbTitle, 12_345, 2024),
      ])
    ).toMatchObject({ providerId: 12_345 })
    expect(
      selectBestSearchResult("KonoSuba: God's Blessing", [
        result(tmdbTitle, 12_345, 2024),
      ])
    ).toMatchObject({ providerId: 12_345 })
  })

  it("matches non-latin titles and folds latin accents", () => {
    expect(
      selectBestSearchResult("몽정기 2", [result("몽정기 2", 99, 2005)])
    ).toMatchObject({ providerId: 99 })
    expect(
      selectBestSearchResult("Tokyo Story", [result("Tôkyô Story", 100, 1953)])
    ).toMatchObject({ providerId: 100 })
  })

  it("treats ampersand and the word and as the same title spelling", () => {
    expect(
      selectBestSearchResult("Law and Order", [result("Law & Order", 549)], {
        requireExactTitleMatch: true,
      })
    ).toMatchObject({ providerId: 549 })
    expect(
      selectBestSearchResult("Law & Order", [result("Law and Order", 550)], {
        requireExactTitleMatch: true,
      })
    ).toMatchObject({ providerId: 550 })
  })

  it("rejects near matches when a folder requires the exact TV title", () => {
    expect(
      selectBestSearchResult(
        "Breaking Ba",
        [result("Breaking Bad", 1396, 2008)],
        { requireExactTitleMatch: true }
      )
    ).toBeUndefined()
    expect(
      selectBestSearchResult("Breaking Ba", [result("Breaking Bad", 1396)])
    ).toMatchObject({ providerId: 1396 })
  })

  it("refuses an exact-title tie across different years", () => {
    const selected = selectBestSearchResult("The Avengers", [
      result("The Avengers", 101, 1998),
      result("The Avengers", 24_428, 2012),
    ])
    expect(selected).toBeUndefined()
  })

  it("prefers a dated exact-title match over an undated duplicate", () => {
    const selected = selectBestSearchResult("The Avengers", [
      result("The Avengers", 1),
      result("The Avengers", 24_428, 2012),
    ])
    expect(selected?.providerId).toBe(24_428)
  })

  it("picks through same-year title ties", () => {
    const selected = selectBestSearchResult("The Avengers", [
      result("The Avengers", 101, 2012),
      result("The Avengers", 24_428, 2012),
    ])
    expect(selected?.providerId).toBe(101)
  })
})

describe("episode title selection", () => {
  const episode = (
    title: string,
    seasonNumber: number,
    episodeNumber: number
  ) => ({
    title,
    seasonNumber,
    episodeNumber,
  })

  it("selects the one episode whose title ends with the filename title", () => {
    const selected = selectEpisodeByTitle("The Platoon Leaders Real Feelings", [
      episode(
        "Narumi's Week at Work - Day 1: The Platoon Leaders' Real Feelings",
        0,
        33
      ),
      episode("The Ambush", 1, 1),
    ])
    expect(selected?.episodeNumber).toBe(33)
  })

  it("prefers an exact title over a suffix match", () => {
    const selected = selectEpisodeByTitle("The Platoon Leaders Real Feelings", [
      episode(
        "Narumi's Week at Work - Day 1: The Platoon Leaders' Real Feelings",
        0,
        33
      ),
      episode("The Platoon Leaders Real Feelings", 1, 9),
    ])
    expect(selected?.seasonNumber).toBe(1)
  })

  it("selects nothing when more than one episode matches", () => {
    expect(
      selectEpisodeByTitle("The Vice-Captains Troubles", [
        episode("Day 2: The Vice-Captain's Troubles", 0, 34),
        episode("Day 2: The Vice-Captain's Troubles", 1, 2),
      ])
    ).toBeUndefined()
  })

  it("does not match a title that only shares its ending with a longer word", () => {
    expect(
      selectEpisodeByTitle("Real Feelings", [episode("Unreal Feelings", 1, 2)])
    ).toBeUndefined()
  })

  it("does not select an episode for a generic episode label", () => {
    expect(
      selectEpisodeByTitle("Episode 1", [episode("Recap - Episode 1", 0, 1)])
    ).toBeUndefined()
    expect(
      selectEpisodeByTitle("Part 2", [episode("Part 2", 1, 2)])
    ).toBeUndefined()
  })

  it("selects an exact title with a single distinctive word", () => {
    const selected = selectEpisodeByTitle("Special Part 1", [
      episode("Special: Part 1", 0, 2),
      episode("Special: Part 2", 0, 3),
    ])
    expect(selected?.seasonNumber).toBe(0)
    expect(selected?.episodeNumber).toBe(2)
  })

  it("does not select a single distinctive word by suffix alone", () => {
    expect(
      selectEpisodeByTitle("Special Part 1", [
        episode("Bonus Special Part 1", 0, 2),
      ])
    ).toBeUndefined()
  })

  it("selects nothing when a single-word exact title appears in two seasons", () => {
    expect(
      selectEpisodeByTitle("Special Part 1", [
        episode("Special: Part 1", 0, 2),
        episode("Special: Part 1", 1, 2),
      ])
    ).toBeUndefined()
  })

  it("selects a short exact title that is unique across seasons", () => {
    const selected = selectEpisodeByTitle("Wall", [
      episode("Wall", 1, 19),
      episode("The Ambush", 1, 1),
    ])
    expect(selected?.seasonNumber).toBe(1)
    expect(selected?.episodeNumber).toBe(19)
  })

  it("selects nothing when a short exact title appears in two episodes", () => {
    expect(
      selectEpisodeByTitle("Wall", [
        episode("Wall", 1, 19),
        episode("Wall", 0, 3),
      ])
    ).toBeUndefined()
  })

  it("does not select a short single word by suffix alone", () => {
    expect(
      selectEpisodeByTitle("Wall", [episode("The Great Wall", 1, 19)])
    ).toBeUndefined()
  })

  it("does not select an episode for a generic label with a number", () => {
    expect(
      selectEpisodeByTitle("Ep 3", [episode("Ep 3", 1, 3)])
    ).toBeUndefined()
    expect(selectEpisodeByTitle("Ep3", [episode("Ep3", 1, 3)])).toBeUndefined()
  })
})

describe("episode title search gate", () => {
  it("allows a short title with a distinctive word", () => {
    expect(canSearchEpisodesByTitle("Wall")).toBe(true)
  })

  it("rejects generic labels, bare digits, and tiny words", () => {
    expect(canSearchEpisodesByTitle("Episode 1")).toBe(false)
    expect(canSearchEpisodesByTitle("Part 2")).toBe(false)
    expect(canSearchEpisodesByTitle("Ep 12")).toBe(false)
    expect(canSearchEpisodesByTitle("Ep 3")).toBe(false)
    expect(canSearchEpisodesByTitle("12")).toBe(false)
    expect(canSearchEpisodesByTitle("Ok")).toBe(false)
    expect(canSearchEpisodesByTitle("A")).toBe(false)
  })
})
