interface TmdbGenreSource {
  readonly genres?: ReadonlyArray<{ readonly name?: string | null }>
  readonly keywords?: {
    readonly results?: ReadonlyArray<{ readonly name?: string | null }> | null
    readonly keywords?: ReadonlyArray<{ readonly name?: string | null }> | null
  }
}

const ANIME_PATTERN = /^anime$/i
const FANTASY_PATTERN =
  /\b(?:fantasy|magic|isekai|sword and sorcery|dragon|witch|wizard|sorcerer|demon|vampire|mythology)\b/i
const SCIENCE_FICTION_PATTERN =
  /\b(?:sci-fi|science fiction|space|alien|cyberpunk|robot|android|mecha|time travel|artificial intelligence|spacecraft)\b/i

const getSpeculativeGenre = (keywords: ReadonlyArray<string>): string => {
  const isFantasy = keywords.some((name) => FANTASY_PATTERN.test(name))
  const isScienceFiction = keywords.some((name) =>
    SCIENCE_FICTION_PATTERN.test(name)
  )
  if (isFantasy === isScienceFiction) {
    return "Sci-Fi & Fantasy"
  }
  return isFantasy ? "Fantasy" : "Sci-Fi"
}

const getNames = (
  entries: ReadonlyArray<{ readonly name?: string | null }>
): Array<string> => entries.flatMap(({ name }) => name?.trim() || [])

export const getGenreNames = ({
  genres = [],
  keywords,
}: TmdbGenreSource): Array<string> => {
  const keywordNames = getNames(keywords?.results ?? keywords?.keywords ?? [])
  const isAnime = keywordNames.some((name) => ANIME_PATTERN.test(name))
  const shortNames = new Map([
    ["Animation", isAnime ? "Anime" : "Animation"],
    ["Action & Adventure", "Action"],
    ["Science Fiction", "Sci-Fi"],
    ["Sci-Fi & Fantasy", getSpeculativeGenre(keywordNames)],
  ])
  return getNames(genres).map((name) => shortNames.get(name) ?? name)
}
