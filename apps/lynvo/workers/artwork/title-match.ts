import { normalizeMediaTitle } from "~shared/media-title"

import type { TmdbSearchResult } from "./tmdb"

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

const tokenMatches = (queryToken: string, candidateToken: string): boolean =>
  queryToken === candidateToken ||
  (queryToken.length >= 4 &&
    candidateToken.length >= 4 &&
    levenshteinWithin(queryToken, candidateToken, 2))

const scoreSearchResultTitleText = (
  normalizedQuery: string,
  queryTokens: ReadonlyArray<string>,
  title: string
): number => {
  const normalizedTitle = normalizeMediaTitle(title)
  if (normalizedTitle === normalizedQuery) {
    return 1
  }
  if (normalizedTitle.startsWith(normalizedQuery)) {
    return 0.9
  }
  const candidateTokens = normalizedTitle.split(" ").filter(Boolean)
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
  queryTokens: ReadonlyArray<string>,
  result: TmdbSearchResult
): number =>
  Math.max(
    ...[result.title, result.originalTitle].flatMap((title) =>
      title
        ? [scoreSearchResultTitleText(normalizedQuery, queryTokens, title)]
        : []
    )
  )

export const scoreSearchResultTitle = (
  query: string,
  result: TmdbSearchResult
): number => {
  const normalizedQuery = normalizeMediaTitle(query)
  return scoreSearchResult(
    normalizedQuery,
    normalizedQuery.split(" ").filter(Boolean),
    result
  )
}

export const selectBestSearchResult = (
  query: string,
  results: ReadonlyArray<TmdbSearchResult>,
  options: { readonly requireExactTitleMatch?: boolean } = {}
): TmdbSearchResult | undefined => {
  const normalizedQuery = normalizeMediaTitle(query)
  const queryTokens = normalizedQuery.split(" ").filter(Boolean)
  if (queryTokens.length === 0) {
    return undefined
  }
  let bestScore = 0
  let topResults: ReadonlyArray<TmdbSearchResult> = []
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

const toTokenList = (value: string): ReadonlyArray<string> =>
  normalizeMediaTitle(value).split(" ").filter(Boolean)

const doAllTokensMatch = (
  leftTokens: ReadonlyArray<string>,
  rightTokens: ReadonlyArray<string>
): boolean =>
  leftTokens.length > 0 &&
  leftTokens.every((leftToken) =>
    rightTokens.some((rightToken) => tokenMatches(leftToken, rightToken))
  )

export const selectLeadingTitleMatch = (
  query: string,
  results: ReadonlyArray<TmdbSearchResult>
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

const distinctiveWords = (normalizedTitle: string): ReadonlyArray<string> =>
  normalizedTitle
    .split(" ")
    .map((word) => word.replaceAll(/\d/g, ""))
    .filter((word) => word !== "" && !GENERIC_EPISODE_LABEL_WORDS.has(word))

const SHORTEST_SUFFIX_MATCH_TITLE_LENGTH = 8

export const canSearchEpisodesByTitle = (episodeTitle: string): boolean =>
  distinctiveWords(normalizeMediaTitle(episodeTitle)).some(
    (word) => word.length >= 3
  )

export const selectEpisodeByTitle = <
  Episode extends { readonly title: string },
>(
  episodeTitle: string,
  episodes: ReadonlyArray<Episode>
): Episode | undefined => {
  if (!canSearchEpisodesByTitle(episodeTitle)) {
    return undefined
  }
  const normalizedQuery = normalizeMediaTitle(episodeTitle)
  const normalizedEpisodes = episodes.map((episode) => ({
    episode,
    normalizedTitle: normalizeMediaTitle(episode.title),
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
