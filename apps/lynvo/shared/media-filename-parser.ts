import {
  MEDIA_FILENAME_MAX_EPISODE_DIGITS,
  MEDIA_YEAR_MAX,
  MEDIA_YEAR_MIN,
} from "./constants"

export interface MediaClassificationCandidate {
  readonly kind:
    | "movie"
    | "episode"
    | "episode-range"
    | "season"
    | "unknown"
    | "ambiguous"
  readonly originalFilename: string
  readonly rawText: string
  readonly title?: string
  readonly normalizedTitle?: string
  readonly year?: number
  readonly seasonNumber?: number
  readonly episodeNumber?: number
  readonly episodeEnd?: number
  readonly episodeTitle?: string
  readonly confidence: "high" | "medium" | "low"
}

const MEDIA_EXTENSION_PATTERN =
  /\.(?:3g2|avi|flac|flv|iso|m2ts|m4v|mkv|mov|mp4|mpeg|mpg|ts|webm|wmv)$/i
const NON_MEDIA_EXTENSION_PATTERN =
  /\.(?:srt|ass|ssa|sub|vtt|idx|smi|nfo|txt|md|json|xml|yml|yaml|html?|pdf|jpg|jpeg|png|webp|gif|bmp|tiff?|avif|ico|torrent|nzb|sfv|md5|sha1|zip|rar|7z|tar|gz|exe|apk|dmg|lnk|url)$/i
const YEAR_PATTERN = /(?:^|\D)((?:19|20)\d{2})(?=\D|$)/g
const EPISODE_RELEASE_YEAR_PATTERN =
  /^\s*(?:\[((?:19|20)\d{2})\]|\(((?:19|20)\d{2})\)|((?:19|20)\d{2})(?!\d))\s*/
const EPISODE_RANGE_PATTERN = new RegExp(
  `\\bS(\\d{1,3})\\s*[\\[\\(\\-]?\\s*E(\\d{1,${MEDIA_FILENAME_MAX_EPISODE_DIGITS}})\\s*[-–]\\s*(?:E)?(\\d{1,${MEDIA_FILENAME_MAX_EPISODE_DIGITS}})\\s*[\\]\\)]?`,
  "i"
)
const EPISODE_PATTERN = new RegExp(
  `\\bS(\\d{1,3})\\s*[\\s._-]*E(\\d{1,${MEDIA_FILENAME_MAX_EPISODE_DIGITS}})\\b`,
  "gi"
)
const SEASON_PATTERN = /\b(?:SEASON\s*|S)(\d{1,3})\b/i
const TRAILING_SEASON_PATTERN = /\b(?:SEASON\s*|S)(\d{1,3})\b[\s)\]-]*$/i
const TRAILING_ORDINAL_SEASON_PATTERN =
  /\s(\d{1,3})(?:st|nd|rd|th)\s+season[\s)\]-]*$/i
const ROMAN_SEASON_NUMERALS = [
  "I",
  "II",
  "III",
  "IV",
  "V",
  "VI",
  "VII",
  "VIII",
  "IX",
  "X",
  "XI",
  "XII",
  "XIII",
  "XIV",
  "XV",
  "XVI",
  "XVII",
  "XVIII",
  "XIX",
  "XX",
]
const TRAILING_ROMAN_TITLE_NUMERAL_PATTERN = new RegExp(
  `\\s+(${ROMAN_SEASON_NUMERALS.slice(1).join("|")})[\\s)\\]-]*$`,
  "i"
)
const TRAILING_ROMAN_SEASON_PATTERN = new RegExp(
  `\\bSEASON\\s+(${ROMAN_SEASON_NUMERALS.slice(1).join("|")})[\\s)\\]-]*$`,
  "i"
)
const ORIGINAL_EPISODE_MARKER_PATTERN = new RegExp(
  `\\bS\\d{1,3}[\\s._-]*E\\d{1,${MEDIA_FILENAME_MAX_EPISODE_DIGITS}}\\b|\\b(?:EPISODE|EP)\\s*\\d{1,${MEDIA_FILENAME_MAX_EPISODE_DIGITS}}\\b`,
  "i"
)
const ORIGINAL_SEASON_MARKER_PATTERN = /\b(?:SEASON\s*|S)\d{1,3}\b/i
const CHILD_EPISODE_PATTERN = new RegExp(
  `\\b(?:EPISODE|EP)\\s*(\\d{1,${MEDIA_FILENAME_MAX_EPISODE_DIGITS}})\\b`,
  "i"
)
const EPISODE_LABEL_PATTERN = new RegExp(
  `\\bEP\\s*(\\d{1,${MEDIA_FILENAME_MAX_EPISODE_DIGITS}})\\b`,
  "gi"
)
const MALFORMED_MARKER_DIGIT_PATTERN = /(?:^|\s)S\d{1,3}\s*[\s._-]*E(?!\d)/i
const MALFORMED_MARKER_PLACEHOLDER_PATTERN =
  /(?:^|\s)S[xy#?*]{1,5}E[xy#?*]{1,5}\b/i
const MALFORMED_MARKER_UPPERCASE_PATTERN = /(?:^|\s)S[A-Z]{2,5}E[A-Z]{2,5}\b/
const TECHNICAL_TOKEN_PATTERN =
  /\b(?:2160p|1440p|1080p|720p|576p|480p|4k|8k|\d{3,4}x\d{3,4}|\d{1,2}bit|hdr10?\+?|hdr|dolby\s+vision|dv|web[- ]?dl|webrip|web|bluray|blu[- ]?ray|brrip|bdrip|hdtc|hdtv|hevc|avc|xvid|divx|x264|x265|h[.\s]?264|h[.\s]?265|av1|aac|dts|ddp|atmos|remux|final\s+cut|subs?|subtitles?|480i|576i|bd|itunes)\b/i
const UPPERCASE_TECHNICAL_TOKEN_PATTERN =
  /\b(?:DD|TRUEHD|AC3|EAC3|DUAL\s+AUDIO|MULTI\s+AUDIO|MULTI|AMZN|NF|ATV|DSNP|HULU|PCOK|STRZ|NTSC|DS4K|DVD|DVDRIP)\b/
const TECHNICAL_TOKEN_PATTERNS = [
  TECHNICAL_TOKEN_PATTERN,
  UPPERCASE_TECHNICAL_TOKEN_PATTERN,
]
const EDITION_PHRASE_PATTERN =
  /(?<=\S)\s+[[(]?(?:extended|theatrical|unrated|uncut|uncensored|special|ultimate|anniversary|international|director['’]?s)\s+(?:cut|edition|version)\b[\])]?/i
const EDITION_TOKEN_PATTERN =
  /(?:^|\s)(?:PROPER|REPACK|RERIP|REMASTERED|EXTENDED|UNCUT|IMAX|COMBINED)\b|\bv\d+\b/
const GENERIC_TITLE_PATTERN = /^(?:file|sample|video|movie|episode|untitled)$/i
const ALTERNATE_TITLE_TOKEN_PATTERN = /\bAKA\b/
const ALTERNATE_TITLE_BOUNDARY_PATTERN = /[[(]|\b(?:19|20)\d{2}\b/
const ALTERNATE_TITLE_MARKER_BOUNDARY_PATTERN =
  /\b(?:S\d{1,3}|SEASON\s*\d{1,3})\b/i

interface MarkerMatch {
  readonly kind: "episode" | "episode-range" | "season"
  readonly index: number
  readonly endIndex: number
  readonly seasonNumber?: number
  readonly episodeNumber?: number
  readonly episodeEnd?: number
}

interface YearMatch {
  readonly year: number
  readonly index: number
}

const stripMediaExtension = (filename: string): string =>
  filename.replace(MEDIA_EXTENSION_PATTERN, "")

const normalizeSeparators = (value: string): string =>
  value.replaceAll(/[._]+/g, " ").replaceAll(/\s+/g, " ").trim()

const getOriginalTitleBeforeMarker = (
  filename: string,
  marker: MarkerMatch | undefined
): string | undefined => {
  if (!marker) {
    return undefined
  }
  const originalText = stripMediaExtension(filename)
  const markerPattern =
    marker.kind === "season"
      ? ORIGINAL_SEASON_MARKER_PATTERN
      : ORIGINAL_EPISODE_MARKER_PATTERN
  const originalMarker = markerPattern.exec(originalText)
  return originalMarker
    ? originalText.slice(0, originalMarker.index)
    : undefined
}

const stripAlternateTitle = (value: string): string => {
  const alternateTokenMatch = ALTERNATE_TITLE_TOKEN_PATTERN.exec(value)
  if (!alternateTokenMatch) {
    return value
  }
  const head = value.slice(0, alternateTokenMatch.index)
  if (!head.trim()) {
    return value
  }
  const tail = value.slice(alternateTokenMatch.index)
  const boundaryMatches = [
    ALTERNATE_TITLE_BOUNDARY_PATTERN.exec(tail),
    ALTERNATE_TITLE_MARKER_BOUNDARY_PATTERN.exec(tail),
    ...TECHNICAL_TOKEN_PATTERNS.map((pattern) => pattern.exec(tail)),
  ].filter((match): match is RegExpExecArray => match !== null)
  const boundaryIndex = boundaryMatches.length
    ? Math.min(...boundaryMatches.map((match) => match.index))
    : undefined
  const keptTail =
    boundaryIndex === undefined ? "" : tail.slice(boundaryIndex).trim()
  return keptTail ? `${head.trim()} ${keptTail}` : head.trim()
}

const LEADING_LIST_INDEX_PATTERN = /^\s*\d{1,3}\.\s+(?=\S)/

const getMatchingText = (filename: string): string =>
  stripAlternateTitle(
    normalizeSeparators(
      stripMediaExtension(filename).replace(LEADING_LIST_INDEX_PATTERN, "")
    )
  )

const getAllYearMatches = (value: string): Array<YearMatch> => {
  const matches: Array<YearMatch> = []
  YEAR_PATTERN.lastIndex = 0
  for (
    let match = YEAR_PATTERN.exec(value);
    match;
    match = YEAR_PATTERN.exec(value)
  ) {
    const year = Number(match[1])
    if (year >= MEDIA_YEAR_MIN && year <= MEDIA_YEAR_MAX) {
      matches.push({
        year,
        index: match.index + match[0].indexOf(match[1] ?? ""),
      })
    }
  }
  return matches
}

const isEnclosedYear = (value: string, index: number): boolean => {
  const before = value[index - 1] ?? ""
  const after = value[index + 4] ?? ""
  return (before === "(" && after === ")") || (before === "[" && after === "]")
}

const getYearMatch = (value: string): YearMatch | undefined => {
  const matches = getAllYearMatches(value)
  if (matches.length === 0) {
    return undefined
  }
  const [leadingMatch, ...laterMatches] = matches
  const explicitYear = matches.find((match) =>
    isEnclosedYear(value, match.index)
  )
  if (explicitYear) {
    return explicitYear
  }
  const titleIsYearLeading =
    leadingMatch !== undefined &&
    value.slice(0, leadingMatch.index).trim() === ""
  if (!titleIsYearLeading) {
    return leadingMatch
  }
  return laterMatches[0]
}

const stripTechnicalAndEditionTokens = (value: string): string =>
  TECHNICAL_TOKEN_PATTERNS.reduce(
    (remainingValue, pattern) => remainingValue.replace(pattern, ""),
    value
  )
    .replace(EDITION_PHRASE_PATTERN, "")
    .replace(EDITION_TOKEN_PATTERN, "")

const findTechnicalTokenStart = (value: string): number | undefined => {
  const starts = [
    ...TECHNICAL_TOKEN_PATTERNS.map((pattern) => pattern.exec(value)?.index),
    EDITION_PHRASE_PATTERN.exec(value)?.index,
    EDITION_TOKEN_PATTERN.exec(value)?.index,
  ].filter((start): start is number => start !== undefined)
  return starts.length ? Math.min(...starts) : undefined
}

const normalizeTitle = (value: string): string | undefined => {
  const withoutReleaseGroups = value.replace(/^\s*(?:\[[^\]]+\]\s*)+/, "")
  const withoutTechnicalTail = stripTechnicalAndEditionTokens(
    withoutReleaseGroups
  )
    .replaceAll(/\s+/g, " ")
    .trim()
  const withoutDanglingPunctuation = withoutTechnicalTail
    .replaceAll(/^[\s[({\-_,.]+|[\s[\])}({\-_,.]+$/g, "")
    .trim()
  const normalized = withoutDanglingPunctuation
    .replaceAll(/(?<=\w)-(?=\w)/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim()
  if (!normalized || GENERIC_TITLE_PATTERN.test(normalized)) {
    return undefined
  }
  return normalized
}

const getNormalizedTitleIdentity = (title: string): string =>
  title
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replaceAll(/['’]/g, "")
    .replaceAll("&", " and ")
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replaceAll(/\s+/g, " ")

const getFilenameEpisodeTitle = (
  suffix: string,
  releaseYear: number | undefined
): string | undefined => {
  const technicalStart = findTechnicalTokenStart(suffix)
  const episodeTitleSuffix =
    technicalStart === undefined ? suffix : suffix.slice(0, technicalStart)
  const leadingYear = EPISODE_RELEASE_YEAR_PATTERN.exec(episodeTitleSuffix)
  const titleSuffix =
    leadingYear &&
    Number(leadingYear[1] ?? leadingYear[2] ?? leadingYear[3]) === releaseYear
      ? episodeTitleSuffix.slice(leadingYear[0].length)
      : episodeTitleSuffix
  return normalizeTitle(titleSuffix.replace(/\s+\([A-F\d]{8}\)\s*$/i, ""))
}

const toAmbiguousCandidate = (
  originalFilename: string
): MediaClassificationCandidate => ({
  kind: "ambiguous",
  originalFilename,
  rawText: originalFilename,
  confidence: "low",
})

const toUnknownCandidate = (
  originalFilename: string
): MediaClassificationCandidate => ({
  kind: "unknown",
  originalFilename,
  rawText: originalFilename,
  confidence: "low",
})

const findUniqueEpisodeLabelMatch = (
  matchingText: string
): RegExpMatchArray | null | undefined => {
  EPISODE_LABEL_PATTERN.lastIndex = 0
  const episodeLabelMatches = [...matchingText.matchAll(EPISODE_LABEL_PATTERN)]
  if (episodeLabelMatches.length > 1) {
    return null
  }
  const [episodeLabelMatch] = episodeLabelMatches
  return episodeLabelMatch
}

const findSeasonEpisodeMarker = (
  matchingText: string
): MarkerMatch | null | undefined => {
  EPISODE_PATTERN.lastIndex = 0
  const episodeMatches = [...matchingText.matchAll(EPISODE_PATTERN)]
  const [firstEpisodeMatch] = episodeMatches
  if (episodeMatches.length > 1) {
    return null
  }
  if (!firstEpisodeMatch) {
    return undefined
  }
  return {
    kind: "episode",
    index: firstEpisodeMatch.index ?? 0,
    endIndex: (firstEpisodeMatch.index ?? 0) + firstEpisodeMatch[0].length,
    seasonNumber: Number(firstEpisodeMatch[1]),
    episodeNumber: Number(firstEpisodeMatch[2]),
  }
}

const findMarkerMatch = (matchingText: string): MarkerMatch | undefined => {
  const rangeMatch = EPISODE_RANGE_PATTERN.exec(matchingText)
  if (rangeMatch) {
    return {
      kind: "episode-range",
      index: rangeMatch.index,
      endIndex: rangeMatch.index + rangeMatch[0].length,
      seasonNumber: Number(rangeMatch[1]),
      episodeNumber: Number(rangeMatch[2]),
      episodeEnd: Number(rangeMatch[3]),
    }
  }

  const seasonEpisodeMarker = findSeasonEpisodeMarker(matchingText)
  if (seasonEpisodeMarker === null) {
    return undefined
  }
  if (seasonEpisodeMarker) {
    return seasonEpisodeMarker
  }

  const episodeLabelMatch = findUniqueEpisodeLabelMatch(matchingText)
  if (episodeLabelMatch === null) {
    return undefined
  }
  if (episodeLabelMatch) {
    const index = episodeLabelMatch.index ?? 0
    return {
      kind: "episode",
      index,
      endIndex: index + episodeLabelMatch[0].length,
      episodeNumber: Number(episodeLabelMatch[1]),
    }
  }
  const seasonMatch = SEASON_PATTERN.exec(matchingText)
  if (!seasonMatch) {
    return undefined
  }
  return {
    kind: "season",
    index: seasonMatch.index,
    endIndex: seasonMatch.index + seasonMatch[0].length,
    seasonNumber: Number(seasonMatch[1]),
  }
}

const NAMED_SEASON_PATTERNS = [
  /\bSEASON\s*(\d{1,3})\b[\s)\]-]*$/i,
  TRAILING_ORDINAL_SEASON_PATTERN,
]

const withNamedSeason = (
  matchingText: string,
  marker: MarkerMatch | undefined
): MarkerMatch | undefined => {
  if (marker?.kind === "season" || marker?.seasonNumber !== 1) {
    return marker
  }
  const titlePrefix = matchingText.slice(0, marker.index)
  const namedSeason = NAMED_SEASON_PATTERNS.map((pattern) =>
    pattern.exec(titlePrefix)
  ).find((match) => match !== null)
  return namedSeason
    ? { ...marker, seasonNumber: Number(namedSeason[1]) }
    : marker
}

const getMarkerTitleText = (
  matchingText: string,
  marker: MarkerMatch | undefined,
  originalFilename: string
): string => {
  if (!marker) {
    return matchingText
  }
  const titlePrefix = matchingText.slice(0, marker.index)
  const trailingSeason = TRAILING_SEASON_PATTERN.exec(titlePrefix)
  if (trailingSeason && Number(trailingSeason[1]) === marker.seasonNumber) {
    return titlePrefix.slice(0, trailingSeason.index)
  }
  const trailingOrdinalSeason =
    TRAILING_ORDINAL_SEASON_PATTERN.exec(titlePrefix)
  if (
    trailingOrdinalSeason &&
    Number(trailingOrdinalSeason[1]) === marker.seasonNumber
  ) {
    return titlePrefix.slice(0, trailingOrdinalSeason.index)
  }
  const trailingRomanSeason = TRAILING_ROMAN_SEASON_PATTERN.exec(titlePrefix)
  if (
    trailingRomanSeason?.[1] &&
    ROMAN_SEASON_NUMERALS.indexOf(trailingRomanSeason[1].toUpperCase()) + 1 ===
      marker.seasonNumber
  ) {
    return titlePrefix.slice(0, trailingRomanSeason.index)
  }
  const trailingRomanTitleNumeral =
    TRAILING_ROMAN_TITLE_NUMERAL_PATTERN.exec(titlePrefix)
  const originalTitleBeforeMarker = getOriginalTitleBeforeMarker(
    originalFilename,
    marker
  )
  const sourceHasSpaceSeparatedRomanNumeral =
    originalTitleBeforeMarker !== undefined &&
    TRAILING_ROMAN_TITLE_NUMERAL_PATTERN.test(originalTitleBeforeMarker)
  if (
    trailingRomanTitleNumeral?.[1] &&
    sourceHasSpaceSeparatedRomanNumeral &&
    ROMAN_SEASON_NUMERALS.indexOf(trailingRomanTitleNumeral[1].toUpperCase()) +
      1 ===
      marker.seasonNumber
  ) {
    return titlePrefix.slice(0, trailingRomanTitleNumeral.index)
  }
  return titlePrefix
}

const createCandidate = ({
  originalFilename,
  matchingText,
  marker,
  parentCandidate,
}: {
  readonly originalFilename: string
  readonly matchingText: string
  readonly marker?: MarkerMatch
  readonly parentCandidate?: MediaClassificationCandidate
}): MediaClassificationCandidate => {
  const yearMatch = getYearMatch(matchingText)
  const markerTitleText = getMarkerTitleText(
    matchingText,
    marker,
    originalFilename
  )
  const technicalStartIndex = findTechnicalTokenStart(markerTitleText)
  const titleEndIndex = technicalStartIndex ?? markerTitleText.length
  const titleBeforeYear = yearMatch
    ? (() => {
        const leadingYearTag =
          /^\s*(?:\[((?:19|20)\d{2})\]|\(((?:19|20)\d{2})\))\s*/.exec(
            markerTitleText
          )
        const titlePrefix = markerTitleText.slice(
          0,
          Math.min(yearMatch.index, titleEndIndex)
        )
        return leadingYearTag &&
          Number(leadingYearTag[1] ?? leadingYearTag[2]) === yearMatch.year &&
          titlePrefix.replace(/^\s*(?:\[|\()/, "").trim() === ""
          ? markerTitleText.slice(leadingYearTag[0].length, titleEndIndex)
          : titlePrefix
      })()
    : markerTitleText.slice(0, titleEndIndex)
  const title = normalizeTitle(titleBeforeYear)
  const resolvedTitle = title ?? parentCandidate?.title
  const resolvedSeason = marker?.seasonNumber ?? parentCandidate?.seasonNumber
  const resolvedYear = yearMatch?.year ?? parentCandidate?.year
  const normalizedTitle = resolvedTitle
    ? getNormalizedTitleIdentity(resolvedTitle)
    : undefined

  if (!resolvedTitle || !normalizedTitle) {
    return toUnknownCandidate(originalFilename)
  }

  if (marker?.kind === "episode-range") {
    return {
      kind: "episode-range",
      originalFilename,
      rawText: originalFilename,
      title: resolvedTitle,
      normalizedTitle,
      year: resolvedYear,
      seasonNumber: resolvedSeason,
      episodeNumber: marker.episodeNumber,
      episodeEnd: marker.episodeEnd,
      confidence: "high",
    }
  }

  if (marker?.kind === "episode") {
    return {
      kind: "episode",
      originalFilename,
      rawText: originalFilename,
      title: resolvedTitle,
      normalizedTitle,
      year: resolvedYear,
      seasonNumber: resolvedSeason,
      episodeNumber: marker.episodeNumber,
      episodeTitle: getFilenameEpisodeTitle(
        matchingText.slice(marker.endIndex),
        yearMatch?.year
      ),
      confidence: "high",
    }
  }

  if (resolvedSeason !== undefined) {
    return {
      kind: "season",
      originalFilename,
      rawText: originalFilename,
      title: resolvedTitle,
      normalizedTitle,
      year: resolvedYear,
      seasonNumber: resolvedSeason,
      confidence: marker ? "high" : "medium",
    }
  }

  return {
    kind: "movie",
    originalFilename,
    rawText: originalFilename,
    title: resolvedTitle,
    normalizedTitle,
    year: resolvedYear,
    confidence: yearMatch ? "high" : "medium",
  }
}

const GROUPED_ABSOLUTE_EPISODE_PATTERN =
  /^\[[^\]]+\]\s*(?<title>.*?\S)(?:\s+\((?<year>(?:19|20)\d{2})\))?(?:(?<dash>\s*-\s*)|\s+)(?<episode>\d{2,4})(?:v\d+)?(?!\s*\((?:19|20)\d{2}\))(?=\s*[[(]|\s+-\s|\s*$)/i
const DASH_ABSOLUTE_EPISODE_PATTERN =
  /^(?<title>.*?\S)(?:\s+\((?<year>(?:19|20)\d{2})\))?\s+-\s+(?<episode>\d{2,4})(?:v\d+)?(?!\s*\((?:19|20)\d{2}\))(?=\s+-\s|\s*[[(]|\s*$)/i
const RESOLUTION_LIKE_EPISODE_NUMBERS = new Set([
  480, 576, 720, 1080, 1440, 2160, 4320,
])

const isYearLikeNumber = (numberText: string): boolean =>
  numberText.length === 4 &&
  Number(numberText) >= MEDIA_YEAR_MIN &&
  Number(numberText) <= MEDIA_YEAR_MAX

const getAbsoluteEpisodeCandidate = (
  originalFilename: string,
  matchingText: string
): MediaClassificationCandidate | undefined => {
  const groupedMatch = GROUPED_ABSOLUTE_EPISODE_PATTERN.exec(matchingText)
  const dashMatch = groupedMatch
    ? undefined
    : DASH_ABSOLUTE_EPISODE_PATTERN.exec(matchingText)
  const match = groupedMatch ?? dashMatch
  if (!match) {
    return undefined
  }

  const titleText = match.groups?.title ?? ""
  const numberText = match.groups?.episode ?? ""
  const yearText = match.groups?.year
  const isDashed = groupedMatch ? match.groups?.dash !== undefined : true
  const episodeNumber = Number(numberText)
  const title = normalizeTitle(titleText)
  const numberStart = match.index + match[0].lastIndexOf(numberText)
  const numberEnd = numberStart + numberText.length
  const overlapsTechnicalToken = [
    ...matchingText.matchAll(new RegExp(TECHNICAL_TOKEN_PATTERN.source, "gi")),
  ].some((technicalMatch) => {
    const tokenStart = technicalMatch.index
    const tokenEnd = tokenStart + technicalMatch[0].length
    return tokenStart < numberEnd && tokenEnd > numberStart
  })
  if (
    !title ||
    isYearLikeNumber(numberText) ||
    (!isDashed && RESOLUTION_LIKE_EPISODE_NUMBERS.has(episodeNumber)) ||
    overlapsTechnicalToken
  ) {
    return undefined
  }

  const year = yearText === undefined ? undefined : Number(yearText)
  const numberEndIndex = match.index + match[0].length
  return {
    kind: "episode",
    originalFilename,
    rawText: originalFilename,
    title,
    normalizedTitle: getNormalizedTitleIdentity(title),
    year,
    episodeNumber,
    episodeTitle: getFilenameEpisodeTitle(
      matchingText.slice(numberEndIndex),
      year
    ),
    confidence: groupedMatch ? "high" : "medium",
  }
}

const parseMarkerlessEpisode = (
  originalFilename: string,
  matchingText: string,
  parentCandidate?: MediaClassificationCandidate
): MediaClassificationCandidate | undefined => {
  const absoluteEpisodeCandidate = getAbsoluteEpisodeCandidate(
    originalFilename,
    matchingText
  )
  if (absoluteEpisodeCandidate) {
    return absoluteEpisodeCandidate
  }

  const childEpisodeMatch = CHILD_EPISODE_PATTERN.exec(matchingText)
  const seasonNumber =
    parentCandidate?.kind === "season"
      ? parentCandidate.seasonNumber
      : undefined
  const hasSeasonContext = seasonNumber !== undefined
  const isTitlelessEpisode =
    childEpisodeMatch !== null &&
    matchingText.slice(0, childEpisodeMatch.index).trim() === ""
  if (childEpisodeMatch && (hasSeasonContext || isTitlelessEpisode)) {
    if (!hasSeasonContext && !parentCandidate?.title) {
      return toUnknownCandidate(originalFilename)
    }
    const episodeMarker = {
      kind: "episode" as const,
      index: childEpisodeMatch.index,
      endIndex: childEpisodeMatch.index + childEpisodeMatch[0].length,
      episodeNumber: Number(childEpisodeMatch[1]),
    }
    const marker: MarkerMatch = hasSeasonContext
      ? { ...episodeMarker, seasonNumber }
      : episodeMarker
    return createCandidate({
      originalFilename,
      matchingText,
      parentCandidate,
      marker,
    })
  }

  return undefined
}

const parseFilename = (
  originalFilename: string,
  parentCandidate?: MediaClassificationCandidate
): MediaClassificationCandidate => {
  if (!originalFilename.trim()) {
    return toUnknownCandidate(originalFilename)
  }

  const matchingText = getMatchingText(originalFilename)
  if (!matchingText) {
    return toUnknownCandidate(originalFilename)
  }

  const marker = withNamedSeason(matchingText, findMarkerMatch(matchingText))
  const episodeMarkerCount = (pattern: RegExp): number => {
    pattern.lastIndex = 0
    return [...matchingText.matchAll(pattern)].length
  }
  const hasRepeatedEpisodeMarkers =
    episodeMarkerCount(EPISODE_PATTERN) +
      episodeMarkerCount(EPISODE_LABEL_PATTERN) >
    1
  const hasMalformedMarker =
    MALFORMED_MARKER_DIGIT_PATTERN.test(matchingText) ||
    MALFORMED_MARKER_PLACEHOLDER_PATTERN.test(matchingText) ||
    MALFORMED_MARKER_UPPERCASE_PATTERN.test(matchingText)
  if (hasRepeatedEpisodeMarkers || hasMalformedMarker) {
    return toAmbiguousCandidate(originalFilename)
  }

  const markerlessEpisode = marker
    ? undefined
    : parseMarkerlessEpisode(originalFilename, matchingText, parentCandidate)
  if (markerlessEpisode) {
    return markerlessEpisode
  }

  return createCandidate({
    originalFilename,
    matchingText,
    marker,
    parentCandidate,
  })
}

export const getReleaseTitleText = (value: string): string | undefined => {
  const normalizedValue = normalizeSeparators(value)
  const technicalTokenStart = findTechnicalTokenStart(normalizedValue)
  return normalizeTitle(
    technicalTokenStart === undefined
      ? normalizedValue
      : normalizedValue.slice(0, technicalTokenStart)
  )
}

export const getMediaFilenameMatchingText = (filename: string): string =>
  getMatchingText(filename)

export const isNonMediaFilename = (filename: string): boolean =>
  NON_MEDIA_EXTENSION_PATTERN.test(filename)

export const parseMediaFilename = (
  filename: string,
  parentFolderName?: string
): MediaClassificationCandidate => {
  const parentCandidate = parentFolderName
    ? parseFilename(parentFolderName)
    : undefined
  return parseFilename(filename, parentCandidate)
}
