import { MEDIA_ARTWORK_COLLECTION_QUERY_LIMIT } from "~shared/api-contracts"
import type { MediaArtworkCollectionMember } from "~shared/api-contracts"
import { getReleaseTitleText } from "~shared/media-filename-parser"
import { normalizeMediaTitle } from "~shared/media-title"

const COLLECTION_KEYWORD_PATTERN =
  /\b(?:trilogy|duology|tetralogy|quadrilogy|pentalogy|hexalogy|septology|octalogy|saga|collection|anthology|box[\s-]?set)\b/i
const COLLECTION_KEYWORD_PATTERN_GLOBAL = new RegExp(
  COLLECTION_KEYWORD_PATTERN.source,
  "gi"
)
// A year range or a parenthesized year is folder decoration; a bare year at the
// end of a label is too. A year in the middle of a label may be the title.
const YEAR_RANGE_PATTERN =
  /[([]\s*(?:19|20)\d{2}\s*(?:-\s*(?:19|20)?\d{2})?\s*[)\]]|\b(?:19|20)\d{2}\s*-\s*(?:19|20)?\d{2}\b/g
const TRAILING_YEAR_PATTERN = /\s(?:19|20)\d{2}\s*$/

// Words that name a folder rather than a film: "Movies" is not a franchise.
const GENERIC_FOLDER_WORDS = new Set([
  "a",
  "all",
  "an",
  "and",
  "dvd",
  "dvds",
  "folder",
  "folders",
  "film",
  "films",
  "download",
  "downloads",
  "hd",
  "library",
  "misc",
  "movie",
  "movies",
  "new",
  "old",
  "of",
  "on",
  "or",
  "other",
  "others",
  "part",
  "parts",
  "season",
  "seasons",
  "the",
  "to",
  "uhd",
  "video",
  "videos",
  "in",
])

// Words that end a shared title without naming it: "Harry Potter and the" is
// the prefix of two films, and its title is "Harry Potter".
const TRAILING_CONNECTOR_WORDS = new Set([
  "a",
  "an",
  "and",
  "chapter",
  "episode",
  "in",
  "of",
  "on",
  "or",
  "part",
  "parts",
  "the",
  "to",
  "vol",
  "volume",
])

const LEADING_ARTICLE_WORDS = new Set(["a", "an", "the"])

const MINIMUM_SINGLE_WORD_LENGTH = 4
const PURE_NUMBER_PATTERN = /^\d+$/

const isSearchableWords = (words: ReadonlyArray<string>): boolean => {
  const [firstWord = ""] = words
  if (
    words.length === 0 ||
    (words.length < 2 && firstWord.length < MINIMUM_SINGLE_WORD_LENGTH)
  ) {
    return false
  }
  return words.some(
    (word) => !GENERIC_FOLDER_WORDS.has(word) && !PURE_NUMBER_PATTERN.test(word)
  )
}

const toWords = (title: string): ReadonlyArray<string> =>
  normalizeMediaTitle(title).split(" ").filter(Boolean)

const dropLeadingArticle = (
  words: ReadonlyArray<string>
): ReadonlyArray<string> => {
  const [firstWord = ""] = words
  return words.length > 1 && LEADING_ARTICLE_WORDS.has(firstWord)
    ? words.slice(1)
    : words
}

const hasCollectionKeyword = (folderLabel: string): boolean =>
  COLLECTION_KEYWORD_PATTERN.test(folderLabel)

const getFolderLabelQuery = (folderLabel: string): string | undefined => {
  const label = folderLabel
    .replaceAll(YEAR_RANGE_PATTERN, " ")
    .replace(TRAILING_YEAR_PATTERN, " ")
    .replaceAll(COLLECTION_KEYWORD_PATTERN_GLOBAL, " ")
  const title = getReleaseTitleText(label)
  if (title === undefined) {
    return undefined
  }
  const words = toWords(title)
  return isSearchableWords(words) ? words.join(" ") : undefined
}

const getCommonLeadingTitleQuery = (
  titles: ReadonlyArray<string>
): string | undefined => {
  const wordLists = titles.map((title) => dropLeadingArticle(toWords(title)))
  const [firstWords = []] = wordLists
  if (wordLists.length < 2) {
    return undefined
  }
  const commonWords: Array<string> = []
  for (const [index, word] of firstWords.entries()) {
    if (!wordLists.every((words) => words[index] === word)) {
      break
    }
    commonWords.push(word)
  }
  while (
    commonWords.length > 0 &&
    TRAILING_CONNECTOR_WORDS.has(commonWords.at(-1) ?? "")
  ) {
    commonWords.pop()
  }
  return isSearchableWords(commonWords) ? commonWords.join(" ") : undefined
}

/**
 * The TMDB collection names to search for a folder of films, in the order to
 * try them. A keyword in the label ("Trilogy", "Saga") makes the cleaned label
 * the first try; otherwise the films' shared title leads. Each name is only a
 * search: the Worker still verifies every film against the collection.
 */
export const getCollectionSearchQueries = (
  folderLabel: string,
  members: ReadonlyArray<MediaArtworkCollectionMember>
): ReadonlyArray<string> => {
  const normalizedLabel = folderLabel
    .replaceAll(/[._]+/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim()
  const labelQuery = getFolderLabelQuery(normalizedLabel)
  const prefixQuery = getCommonLeadingTitleQuery(
    members.map((member) => member.title)
  )
  const orderedQueries = hasCollectionKeyword(normalizedLabel)
    ? [labelQuery, prefixQuery]
    : [prefixQuery, labelQuery]
  return [
    ...new Set(
      orderedQueries.filter((query): query is string => query !== undefined)
    ),
  ].slice(0, MEDIA_ARTWORK_COLLECTION_QUERY_LIMIT)
}
