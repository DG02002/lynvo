import type { TmdbSearchResult } from "./tmdb-adapter"

// Titles must normalize the same way on both sides of the comparison.
// Apostrophes join the word they sit in ("God's" is the one token "gods"),
// because release filenames drop them ("Gods") while TMDB keeps them;
// splitting there makes every apostrophe title unmatchable. Unicode
// letters survive so non-latin scripts compare at all, and latin accents
// fold so "Tokyo" still finds "Tôkyô".
const normalizeTitle = (value: string): string =>
  value
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replaceAll(/['’]/g, "")
    .replaceAll("&", " and ")
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim()

const levenshteinWithin = (
  left: string,
  right: string,
  limit: number
): boolean => {
  if (Math.abs(left.length - right.length) > limit) {
    return false
  }
  if (left === right) {
    return true
  }
  let previousRow = Array.from(
    { length: right.length + 1 },
    (_, index) => index
  )
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const currentRow = [leftIndex]
    let rowMinimum = leftIndex
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const substitutionCost =
        left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1
      const distance = Math.min(
        (previousRow[rightIndex - 1] ?? 0) + substitutionCost,
        (previousRow[rightIndex] ?? 0) + 1,
        (currentRow[rightIndex - 1] ?? 0) + 1
      )
      currentRow.push(distance)
      rowMinimum = Math.min(rowMinimum, distance)
    }
    if (rowMinimum > limit) {
      return false
    }
    previousRow = currentRow
  }
  return (previousRow[right.length] ?? Number.POSITIVE_INFINITY) <= limit
}

/** Typos of meaningful words still match: "Overload" finds "Overlord". */
const tokenMatches = (queryToken: string, candidateToken: string): boolean =>
  queryToken === candidateToken ||
  (queryToken.length >= 4 &&
    candidateToken.length >= 4 &&
    levenshteinWithin(queryToken, candidateToken, 2))

const scoreSearchResultTitleText = (
  normalizedQuery: string,
  queryTokens: readonly string[],
  title: string
): number => {
  const normalizedTitle = normalizeTitle(title)
  if (normalizedTitle === normalizedQuery) {
    return 1
  }
  if (normalizedTitle.startsWith(normalizedQuery)) {
    return 0.9
  }
  const candidateTokens = normalizedTitle.split(" ").filter(Boolean)
  // Year-like tokens are filters, not identity: "Overload 2015" must match
  // a plain-titled "Overlord".
  const identityTokens = queryTokens.filter(
    (queryToken) => !/^\d{4}$/.test(queryToken)
  )
  if (identityTokens.length === 0) {
    return 0
  }
  const matchedTokens = identityTokens.filter((identityToken) =>
    candidateTokens.some((candidateToken) =>
      tokenMatches(identityToken, candidateToken)
    )
  ).length
  return matchedTokens === identityTokens.length ? 0.75 : 0
}

const scoreSearchResult = (
  normalizedQuery: string,
  queryTokens: readonly string[],
  result: TmdbSearchResult
): number =>
  Math.max(
    ...[result.title, result.originalTitle]
      .filter((title): title is string => Boolean(title))
      .map((title) =>
        scoreSearchResultTitleText(normalizedQuery, queryTokens, title)
      )
  )

/**
 * Relative strength of a result's title match for a query; 0 means the title
 * does not match at all. Exposed so callers can compare a year-filtered pick
 * against an unfiltered one.
 */
export const scoreSearchResultTitle = (
  query: string,
  result: TmdbSearchResult
): number => {
  const normalizedQuery = normalizeTitle(query)
  return scoreSearchResult(
    normalizedQuery,
    normalizedQuery.split(" ").filter(Boolean),
    result
  )
}

/**
 * TMDB ranks loosely and returns fuzzy hits first when the query is
 * mistyped, so the first result is regularly a different work entirely.
 * Only a result whose display title or original title genuinely matches the
 * query is used; when nothing matches, no artwork beats wrong artwork. An
 * exact-title tie across different years ("The Avengers" 1998 vs 2012) is
 * the same ambiguity: the picker decides through the empty outcome's
 * candidates instead of a silent coin flip.
 */
export const selectBestSearchResult = (
  query: string,
  results: readonly TmdbSearchResult[],
  options: { readonly requireExactTitleMatch?: boolean } = {}
): TmdbSearchResult | undefined => {
  const normalizedQuery = normalizeTitle(query)
  const queryTokens = normalizedQuery.split(" ").filter(Boolean)
  if (queryTokens.length === 0) {
    return undefined
  }
  let bestScore = 0
  let topResults: readonly TmdbSearchResult[] = []
  for (const result of results) {
    const score = scoreSearchResult(normalizedQuery, queryTokens, result)
    if (score > bestScore && (!options.requireExactTitleMatch || score === 1)) {
      bestScore = score
      topResults = [result]
    } else if (
      score > 0 &&
      score === bestScore &&
      (!options.requireExactTitleMatch || score === 1)
    ) {
      topResults = [...topResults, result]
    }
  }
  if (bestScore < 0.75) {
    return undefined
  }
  // Missing years do not establish a conflict; prefer the result with a
  // known year when it is the only dated candidate.
  const topResultsWithYears = topResults.filter(
    (result) => result.year !== undefined
  )
  const distinctYears = new Set(
    topResultsWithYears.map((result) => result.year)
  )
  if (distinctYears.size > 1) {
    return undefined
  }
  return topResultsWithYears[0] ?? topResults[0]
}

const toTokenList = (value: string): readonly string[] =>
  normalizeTitle(value).split(" ").filter(Boolean)

const doAllTokensMatch = (
  leftTokens: readonly string[],
  rightTokens: readonly string[]
): boolean =>
  leftTokens.length > 0 &&
  leftTokens.every((leftToken) =>
    rightTokens.some((rightToken) => tokenMatches(leftToken, rightToken))
  )

/**
 * Anime-style titles hide the work as a named season of the parent show:
 * TMDB has no standalone "Bleach: Thousand-Year Blood War" entry — it is
 * season 2 of "Bleach". When the full title search only surfaces the
 * parent, the parent is a candidate whose title leads the query.
 */
export const selectLeadingTitleMatch = (
  query: string,
  results: readonly TmdbSearchResult[]
): TmdbSearchResult | undefined => {
  const queryTokens = toTokenList(query)
  let bestResult: TmdbSearchResult | undefined
  let bestPrefixLength = 0
  for (const result of results) {
    const resultTokens = toTokenList(result.title)
    const maxPrefixLength = Math.min(resultTokens.length, queryTokens.length)
    let prefixLength = 0
    while (
      prefixLength < maxPrefixLength &&
      tokenMatches(
        queryTokens[prefixLength] ?? "",
        resultTokens[prefixLength] ?? ""
      )
    ) {
      prefixLength += 1
    }
    const coversWholeTitle = prefixLength === resultTokens.length
    const leavesSubtitleRemainder = prefixLength < queryTokens.length
    if (
      coversWholeTitle &&
      leavesSubtitleRemainder &&
      prefixLength > bestPrefixLength
    ) {
      bestResult = result
      bestPrefixLength = prefixLength
    }
  }
  return bestResult
}

// "Episode 1" and "Part 2" name no particular episode, so a title made only of
// these words must not select one.
const GENERIC_EPISODE_LABEL_WORDS = new Set([
  "a",
  "an",
  "chapter",
  "and",
  "ep",
  "episode",
  "in",
  "of",
  "on",
  "part",
  "pt",
  "scene",
  "the",
  "to",
])

/**
 * The words of a normalized episode title that name a particular episode.
 * Digits are dropped from each word first, so "Ep3" reads as the generic
 * label "Ep" rather than a distinctive word.
 */
const distinctiveWords = (normalizedTitle: string): readonly string[] =>
  normalizedTitle
    .split(" ")
    .map((word) => word.replaceAll(/\d/g, ""))
    .filter((word) => word !== "" && !GENERIC_EPISODE_LABEL_WORDS.has(word))

const SHORTEST_SUFFIX_MATCH_TITLE_LENGTH = 8

/**
 * Whether a filename title is specific enough to search TMDB episodes for. It
 * is the gate before any season is fetched, so a title made only of generic
 * labels or digits ("Episode 1", "Ep 3") or of 1-2 letter words never costs a
 * season lookup. Short titles pass here because an exact match is still safe;
 * selectEpisodeByTitle applies the stricter rule for suffix matches.
 */
export const canSearchEpisodesByTitle = (episodeTitle: string): boolean =>
  distinctiveWords(normalizeTitle(episodeTitle)).some(
    (word) => word.length >= 3
  )

/**
 * Release filenames can carry an episode title under numbers TMDB never used.
 * A title selects an episode only when exactly one episode's title equals it,
 * or ends with it at a word boundary ("Narumi's Week at Work - Day 1: The
 * Platoon Leaders' Real Feelings" ends with "The Platoon Leaders Real
 * Feelings"). An exact match outranks a suffix match, and a tie between
 * equal-ranked matches selects nothing. A suffix match also needs a title of
 * at least eight characters with two distinctive words, so "Special Part 1"
 * does not select "Bonus Special Part 1" and "Wall" does not select "The Great
 * Wall".
 */
export const selectEpisodeByTitle = <
  Episode extends { readonly title: string },
>(
  episodeTitle: string,
  episodes: readonly Episode[]
): Episode | undefined => {
  if (!canSearchEpisodesByTitle(episodeTitle)) {
    return undefined
  }
  const normalizedQuery = normalizeTitle(episodeTitle)
  const normalizedEpisodes = episodes.map((episode) => ({
    episode,
    normalizedTitle: normalizeTitle(episode.title),
  }))
  const exactMatches = normalizedEpisodes.filter(
    ({ normalizedTitle }) => normalizedTitle === normalizedQuery
  )
  if (exactMatches.length > 0) {
    return exactMatches.length === 1 ? exactMatches[0]?.episode : undefined
  }
  if (
    normalizedQuery.length < SHORTEST_SUFFIX_MATCH_TITLE_LENGTH ||
    distinctiveWords(normalizedQuery).length < 2
  ) {
    return undefined
  }
  const suffixMatches = normalizedEpisodes.filter(({ normalizedTitle }) =>
    normalizedTitle.endsWith(` ${normalizedQuery}`)
  )
  return suffixMatches.length === 1 ? suffixMatches[0]?.episode : undefined
}

/** The season name must account for every query token the parent title did not. */
export const doesSeasonNameCoverRemainder = (
  query: string,
  showTitle: string,
  seasonName: string
): boolean => {
  const queryTokens = toTokenList(query)
  const showTitleTokens = toTokenList(showTitle)
  const seasonNameTokens = toTokenList(seasonName)
  if (
    showTitleTokens.length === 0 ||
    showTitleTokens.length >= queryTokens.length
  ) {
    return false
  }
  const remainderTokens = queryTokens.slice(showTitleTokens.length)
  return (
    doAllTokensMatch(remainderTokens, seasonNameTokens) &&
    doAllTokensMatch(seasonNameTokens, remainderTokens)
  )
}
