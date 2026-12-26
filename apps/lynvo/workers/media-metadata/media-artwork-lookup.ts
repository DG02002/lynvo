import type {
  MediaArtworkCandidate,
  MediaArtworkCollectionMember,
  MediaArtworkIdentity,
  MediaArtworkRequest,
  MediaArtworkResult,
} from "../../shared/api-contracts"
import { normalizeMediaTitle } from "../../shared/media-title"
import {
  canSearchEpisodesByTitle,
  doesSeasonNameCoverRemainder,
  scoreSearchResultTitle,
  selectBestSearchResult,
  selectEpisodeByTitle,
  selectLeadingTitleMatch,
} from "./search-result-selection"
import { createTmdbAdapter } from "./tmdb-adapter"
import type {
  TmdbAdapter,
  TmdbAdapterResult,
  TmdbCollection,
  TmdbCollectionPart,
  TmdbSearchResult,
} from "./tmdb-adapter"

export type MediaArtworkLookupOutcome =
  | { status: "resolved"; result: MediaArtworkResult }
  | { status: "empty"; candidates?: ReadonlyArray<MediaArtworkCandidate> }
  | { status: "failed" }

interface MediaArtworkLookupEnvironment {
  readonly TMDB_API_READ_ACCESS_TOKEN?: string
}

interface MediaArtworkLookupDependencies {
  readonly fetch: typeof globalThis.fetch
}

const failedOutcome: MediaArtworkLookupOutcome = { status: "failed" }
const emptyOutcome: MediaArtworkLookupOutcome = { status: "empty" }

const toIdentity = (result: TmdbSearchResult): MediaArtworkIdentity =>
  result.year === undefined
    ? { providerId: result.providerId, title: result.title }
    : {
        providerId: result.providerId,
        title: result.title,
        year: result.year,
      }

const toCandidates = (
  mediaKind: "movie" | "tv",
  results: ReadonlyArray<TmdbSearchResult> | undefined
): ReadonlyArray<MediaArtworkCandidate> | undefined =>
  results?.length
    ? results.slice(0, 5).map((result) =>
        Object.assign({}, toIdentity(result), {
          mediaKind,
          posterPath: result.posterPath,
        })
      )
    : undefined

/**
 * Identity-resolved lookups fetch by immutable provider id, so the result
 * cannot belong to a different work; the matching step does not run.
 */
const lookupArtworkById = async (
  adapter: TmdbAdapter,
  request: MediaArtworkRequest
): Promise<MediaArtworkLookupOutcome> => {
  if (request.providerId === undefined) {
    return emptyOutcome
  }
  const details =
    request.mediaKind === "movie"
      ? await adapter.getMovieDetails(request.providerId)
      : await adapter.getTvDetails(request.providerId)
  if (details.kind !== "success" || !details.value) {
    return failedOutcome
  }
  return {
    status: "resolved",
    result: {
      posterPath: details.value.posterPath,
      genres: details.value.genres,
      contentRating: details.value.contentRating,
      identity: toIdentity({
        providerId: request.providerId,
        title: details.value.title,
        year: details.value.year,
      }),
    },
  }
}

/**
 * No confident match still leaves the picker something to choose from:
 * candidates ride along on the empty outcome instead of being discarded.
 */
const toEmptyOutcome = (
  mediaKind: "movie" | "tv",
  results: ReadonlyArray<TmdbSearchResult> | undefined
): MediaArtworkLookupOutcome => ({
  status: "empty",
  candidates: toCandidates(mediaKind, results),
})

// A year-filtered search may only surface a fuzzy title match: season packs
// stamp the season's year, not the show's premiere year, so the filter hides
// the real work and a token-subset title slides through ("The Bear" year 2024
// matches "The Hungry Games: Alaska's Big Bear Challenge" instead of the
// 2022 show). Only a strong title match (exact or leading) settles without an
// unfiltered pass, which then wins whenever its title matches better.
const STRONG_TITLE_MATCH_SCORE = 0.9

interface TmdbSearchResponse {
  readonly kind: "success"
  readonly value: ReadonlyArray<TmdbSearchResult>
}

interface TitleSearchRequest {
  readonly title: string
  readonly year?: number
  readonly requireExactTitleMatch?: boolean
}

interface SearchResponseSelection {
  readonly title: string
  readonly filteredSearch: TmdbSearchResponse | undefined
  readonly unfilteredSearch: TmdbSearchResponse
  readonly requireExactTitleMatch?: boolean
}

const selectSearchResponseByTitle = ({
  title,
  filteredSearch,
  unfilteredSearch,
  requireExactTitleMatch = false,
}: SearchResponseSelection): TmdbSearchResponse => {
  if (!filteredSearch) {
    return unfilteredSearch
  }
  const selectionOptions = { requireExactTitleMatch }
  const filteredBest = selectBestSearchResult(
    title,
    filteredSearch.value,
    selectionOptions
  )
  const unfilteredBest = selectBestSearchResult(
    title,
    unfilteredSearch.value,
    selectionOptions
  )
  const filteredScore = filteredBest
    ? scoreSearchResultTitle(title, filteredBest)
    : 0
  const unfilteredScore = unfilteredBest
    ? scoreSearchResultTitle(title, unfilteredBest)
    : 0
  return unfilteredScore > filteredScore ? unfilteredSearch : filteredSearch
}

const searchSelectingByTitle = async (
  search: (
    title: string,
    year?: number
  ) => Promise<TmdbAdapterResult<ReadonlyArray<TmdbSearchResult>>>,
  searchRequest: TitleSearchRequest
): Promise<TmdbAdapterResult<ReadonlyArray<TmdbSearchResult>>> => {
  const { title, year, requireExactTitleMatch } = searchRequest
  const selectionOptions = { requireExactTitleMatch }
  const filteredSearch =
    year === undefined ? undefined : await search(title, year)
  if (filteredSearch && filteredSearch.kind !== "success") {
    return filteredSearch
  }
  if (filteredSearch) {
    const filteredBest = selectBestSearchResult(
      title,
      filteredSearch.value ?? [],
      selectionOptions
    )
    if (
      filteredBest &&
      scoreSearchResultTitle(title, filteredBest) >= STRONG_TITLE_MATCH_SCORE
    ) {
      return filteredSearch
    }
  }
  const unfilteredSearch = await search(title)
  if (unfilteredSearch.kind !== "success" || !filteredSearch) {
    return unfilteredSearch
  }
  return selectSearchResponseByTitle({
    title,
    filteredSearch,
    unfilteredSearch,
    requireExactTitleMatch,
  })
}

const searchTvSelectingByTitle = (
  adapter: TmdbAdapter,
  searchRequest: TitleSearchRequest
) => searchSelectingByTitle(adapter.searchTv, searchRequest)

interface SubtitleSeasonArtwork {
  readonly posterPath: string | undefined
  readonly stillPath?: string
  readonly episodeTitle?: string
  readonly identity: MediaArtworkIdentity
}

type SubtitleSeasonArtworkLookup =
  | { readonly kind: "resolved"; readonly artwork: SubtitleSeasonArtwork }
  | { readonly kind: "unmatched" }
  | { readonly kind: "failed" }

interface SubtitleSeasonArtworkOptions {
  readonly episodeNumber?: number
  readonly episodeGroupNumber?: number
}

interface SubtitleSeasonArtworkLookupRequest {
  readonly adapter: TmdbAdapter
  readonly title: string
  readonly results: ReadonlyArray<TmdbSearchResult>
  readonly options?: SubtitleSeasonArtworkOptions
}

/**
 * "Parent Title Subtitle" works live as named seasons of the parent show
 * on TMDB. When the parent surfaced in the results, its season list is
 * searched for one whose name covers the leftover query tokens; the file's
 * own season numbering cannot be trusted there (scene packs renumber
 * cours), so the matched season's artwork wins.
 */
const lookupSubtitleSeasonArtwork = async (
  request: SubtitleSeasonArtworkLookupRequest
): Promise<SubtitleSeasonArtworkLookup> => {
  const { adapter, title, results, options = {} } = request
  const parentShow = selectLeadingTitleMatch(title, results)
  if (!parentShow) {
    return { kind: "unmatched" }
  }
  const seasonList = await adapter.getTvSeasonList(parentShow.providerId)
  if (seasonList.kind !== "success") {
    return seasonList.kind === "failure" &&
      seasonList.failureKind !== "permanent"
      ? { kind: "failed" }
      : { kind: "unmatched" }
  }
  const matchedSeason = (seasonList.value ?? []).find((season) =>
    doesSeasonNameCoverRemainder(title, parentShow.title, season.name)
  )
  if (!matchedSeason) {
    return { kind: "unmatched" }
  }
  const [seasonDetails, episodeDetails] = await Promise.all([
    adapter.getTvSeasonDetails(
      parentShow.providerId,
      matchedSeason.seasonNumber
    ),
    options.episodeNumber === undefined
      ? Promise.resolve(undefined)
      : adapter.getTvEpisodeDetails({
          providerId: parentShow.providerId,
          seasonNumber: matchedSeason.seasonNumber,
          episodeNumber: options.episodeNumber,
          episodeGroupName: matchedSeason.name,
          episodeGroupNumber: options.episodeGroupNumber,
        }),
  ])
  if (
    (seasonDetails.kind === "failure" &&
      seasonDetails.failureKind !== "permanent") ||
    (episodeDetails?.kind === "failure" &&
      episodeDetails.failureKind !== "permanent")
  ) {
    return { kind: "failed" }
  }
  const episodeMetadata =
    episodeDetails?.kind === "success" ? episodeDetails.value : undefined
  return {
    kind: "resolved",
    artwork: {
      posterPath:
        (seasonDetails.kind === "success"
          ? seasonDetails.value?.posterPath
          : undefined) ?? parentShow.posterPath,
      stillPath: episodeMetadata?.stillPath,
      episodeTitle: episodeMetadata?.title,
      identity: toIdentity(parentShow),
    },
  }
}

const toSubtitleSeasonArtworkOutcome = (
  lookup: SubtitleSeasonArtworkLookup,
  searchResults: ReadonlyArray<TmdbSearchResult>
): MediaArtworkLookupOutcome => {
  if (lookup.kind === "failed") {
    return failedOutcome
  }
  if (lookup.kind === "unmatched") {
    return toEmptyOutcome("tv", searchResults)
  }
  return {
    status: "resolved",
    result: {
      ...lookup.artwork,
      candidates: toCandidates("tv", searchResults),
    },
  }
}

type EpisodeSeasonResolution =
  | { readonly kind: "season"; readonly seasonNumber: number }
  | { readonly kind: "show-only" }
  | { readonly kind: "failed" }

const resolveEpisodeSeason = async (
  adapter: TmdbAdapter,
  show: TmdbSearchResult,
  requestedSeasonNumber: number | undefined
): Promise<EpisodeSeasonResolution> => {
  if (requestedSeasonNumber !== undefined) {
    return { kind: "season", seasonNumber: requestedSeasonNumber }
  }
  const seasonList = await adapter.getTvSeasonList(show.providerId)
  if (seasonList.kind !== "success") {
    return seasonList.kind === "failure" &&
      seasonList.failureKind === "permanent"
      ? { kind: "show-only" }
      : { kind: "failed" }
  }
  const regularSeasonNumbers = seasonList.value
    .filter((season) => season.seasonNumber > 0)
    .map((season) => season.seasonNumber)
  const [onlyRegularSeasonNumber] = regularSeasonNumbers
  return regularSeasonNumbers.length === 1 &&
    onlyRegularSeasonNumber !== undefined
    ? { kind: "season", seasonNumber: onlyRegularSeasonNumber }
    : { kind: "show-only" }
}

interface CanonicalTvCoordinates {
  readonly seasonNumber: number
  readonly episodeNumber?: number
}

type CanonicalTvCoordinatesLookup =
  | { readonly kind: "resolved"; readonly coordinates: CanonicalTvCoordinates }
  | { readonly kind: "unmapped" }
  | { readonly kind: "failed" }

/**
 * Release files number episodes in TheTVDB order. When TMDB publishes that
 * order as an episode group, the release coordinates map onto the canonical
 * TMDB season and episode. A missing group or entry keeps the coordinates
 * the release gave. A missing order entry is unmapped, while a transient
 * lookup failure must not be cached as a poster from the release season.
 */
const toCanonicalTvCoordinates = async ({
  adapter,
  providerId,
  seasonNumber,
  episodeNumber,
}: {
  readonly adapter: TmdbAdapter
  readonly providerId: number
  readonly seasonNumber: number
  readonly episodeNumber?: number
}): Promise<CanonicalTvCoordinatesLookup> => {
  const releaseCoordinates = { seasonNumber, episodeNumber }
  const episodeOrder = await adapter.getTvdbEpisodeOrder(providerId)
  if (
    episodeOrder.kind === "failure" &&
    episodeOrder.failureKind !== "permanent"
  ) {
    return { kind: "failed" }
  }
  if (episodeOrder.kind !== "success" || !episodeOrder.value) {
    return { kind: "resolved", coordinates: releaseCoordinates }
  }
  const orderedGroups = episodeOrder.value.toSorted(
    (left, right) => left.order - right.order
  )
  const isSpecialsGroup = (group: (typeof orderedGroups)[number]) =>
    group.name?.trim().toLowerCase().includes("special") === true ||
    (group.episodes.length > 0 &&
      group.episodes.every((episode) => episode.seasonNumber === 0))
  const specialsGroup = orderedGroups.find(isSpecialsGroup)
  const group =
    seasonNumber === 0
      ? specialsGroup
      : orderedGroups.filter((candidate) => !isSpecialsGroup(candidate))[
          seasonNumber - 1
        ]
  if (!group) {
    return { kind: "unmapped" }
  }
  if (episodeNumber === undefined) {
    const [firstEpisode] = group.episodes.toSorted(
      (left, right) => left.order - right.order
    )
    return firstEpisode
      ? {
          kind: "resolved",
          coordinates: { seasonNumber: firstEpisode.seasonNumber },
        }
      : { kind: "unmapped" }
  }
  const episode = group.episodes.find(
    (candidate) => candidate.order === episodeNumber - 1
  )
  return episode
    ? {
        kind: "resolved",
        coordinates: {
          seasonNumber: episode.seasonNumber,
          episodeNumber: episode.episodeNumber,
        },
      }
    : { kind: "unmapped" }
}

const toShowPosterOutcome = (
  show: TmdbSearchResult,
  searchResults: ReadonlyArray<TmdbSearchResult>
): MediaArtworkLookupOutcome => ({
  status: "resolved",
  result: {
    posterPath: show.posterPath,
    identity: toIdentity(show),
    candidates: toCandidates("tv", searchResults),
  },
})

const lookupEpisodeArtworkWithoutSelectedShow = async ({
  adapter,
  request,
  episodeNumber,
  searchResults,
}: {
  readonly adapter: TmdbAdapter
  readonly request: MediaArtworkRequest
  readonly episodeNumber: number
  readonly searchResults: ReadonlyArray<TmdbSearchResult>
}): Promise<MediaArtworkLookupOutcome> => {
  const subtitleSeason = await lookupSubtitleSeasonArtwork({
    adapter,
    title: request.title,
    results: searchResults,
    options: {
      episodeNumber,
      episodeGroupNumber: request.seasonNumber,
    },
  })
  return toSubtitleSeasonArtworkOutcome(subtitleSeason, searchResults)
}

// Every season is searched by title, so a show with more seasons than this is
// left unsearched rather than searched partially: a partial search could miss
// the only match or find a duplicate that a skipped season would have made
// ambiguous.
const MAX_EPISODE_TITLE_SEASON_LOOKUPS = 20
const EPISODE_TITLE_SEASON_LOOKUP_BATCH_SIZE = 4

type TmdbSeasonEpisodesResult = Awaited<
  ReturnType<TmdbAdapter["getTvSeasonEpisodes"]>
>

const getSeasonEpisodesInBatches = async (
  adapter: TmdbAdapter,
  providerId: number,
  seasonNumbers: ReadonlyArray<number>
): Promise<Array<TmdbSeasonEpisodesResult>> => {
  const results: Array<TmdbSeasonEpisodesResult> = []
  async function readBatch(
    index: number
  ): Promise<Array<TmdbSeasonEpisodesResult>> {
    if (index >= seasonNumbers.length) {
      return results
    }
    const batch = seasonNumbers.slice(
      index,
      index + EPISODE_TITLE_SEASON_LOOKUP_BATCH_SIZE
    )
    const batchResults = await Promise.all(
      batch.map((seasonNumber) =>
        adapter.getTvSeasonEpisodes(providerId, seasonNumber)
      )
    )
    results.push(...batchResults)
    if (
      batchResults.some(
        (result) =>
          result.kind === "failure" && result.failureKind !== "permanent"
      )
    ) {
      return results
    }
    return readBatch(index + batch.length)
  }
  return readBatch(0)
}

interface TitledEpisode {
  readonly seasonNumber: number
  readonly episodeNumber: number
  readonly title: string
  readonly stillPath?: string
  readonly seasonPosterPath: string | undefined
}

type EpisodeTitleSearch =
  | { readonly kind: "matched"; readonly episode: TitledEpisode }
  | { readonly kind: "unmatched" }
  | { readonly kind: "failed" }

const selectEpisodeFromSeasonResults = (
  episodeTitle: string,
  seasons: ReadonlyArray<TmdbSeasonEpisodesResult>
): EpisodeTitleSearch => {
  const episodes: Array<TitledEpisode> = []
  for (const season of seasons) {
    if (season.kind === "failure" && season.failureKind !== "permanent") {
      return { kind: "failed" }
    }
    if (season.kind === "success") {
      episodes.push(
        ...season.value.episodes.map((episode) => ({
          seasonNumber: episode.seasonNumber,
          episodeNumber: episode.episodeNumber,
          title: episode.title,
          stillPath: episode.stillPath,
          seasonPosterPath: season.value.posterPath,
        }))
      )
    }
  }
  const episode = selectEpisodeByTitle(episodeTitle, episodes)
  return episode ? { kind: "matched", episode } : { kind: "unmatched" }
}

/**
 * The exact season and episode can be missing from TMDB (a season filed under
 * Specials, or numbering TMDB never used) while the filename still names the
 * episode. Only a transient failure is "failed"; a permanent failure of one
 * season leaves that season's episodes out of the search.
 */
const searchEpisodesByTitle = async (
  adapter: TmdbAdapter,
  providerId: number,
  episodeTitle: string
): Promise<EpisodeTitleSearch> => {
  if (!canSearchEpisodesByTitle(episodeTitle)) {
    return { kind: "unmatched" }
  }
  const seasonList = await adapter.getTvSeasonList(providerId)
  if (seasonList.kind !== "success") {
    return seasonList.kind === "failure" &&
      seasonList.failureKind !== "permanent"
      ? { kind: "failed" }
      : { kind: "unmatched" }
  }
  if (seasonList.value.length > MAX_EPISODE_TITLE_SEASON_LOOKUPS) {
    return { kind: "unmatched" }
  }
  const seasons = await getSeasonEpisodesInBatches(
    adapter,
    providerId,
    seasonList.value.map((season) => season.seasonNumber)
  )
  return selectEpisodeFromSeasonResults(episodeTitle, seasons)
}

interface EpisodeArtworkForShowRequest {
  readonly adapter: TmdbAdapter
  readonly show: TmdbSearchResult
  readonly searchResults: ReadonlyArray<TmdbSearchResult>
  readonly episodeNumber: number
  readonly episodeTitle: string | undefined
  readonly releaseSeasonNumber: number
  readonly requestedSeasonNumber: number | undefined
}

const toResolvedEpisodeOutcome = (
  show: TmdbSearchResult,
  searchResults: ReadonlyArray<TmdbSearchResult>,
  episode: TitledEpisode
): MediaArtworkLookupOutcome => ({
  status: "resolved",
  result: {
    posterPath: episode.seasonPosterPath ?? show.posterPath,
    stillPath: episode.stillPath,
    episodeTitle: episode.title,
    seasonNumber: episode.seasonNumber,
    episodeNumber: episode.episodeNumber,
    identity: toIdentity(show),
    candidates: toCandidates("tv", searchResults),
  },
})

const lookupUnmappedEpisodeArtwork = async ({
  adapter,
  show,
  searchResults,
  episodeTitle,
}: {
  readonly adapter: TmdbAdapter
  readonly show: TmdbSearchResult
  readonly searchResults: ReadonlyArray<TmdbSearchResult>
  readonly episodeTitle: string | undefined
}): Promise<MediaArtworkLookupOutcome> => {
  if (episodeTitle === undefined) {
    return toEmptyOutcome("tv", searchResults)
  }
  const titledSearch = await searchEpisodesByTitle(
    adapter,
    show.providerId,
    episodeTitle
  )
  if (titledSearch.kind === "failed") {
    return failedOutcome
  }
  if (titledSearch.kind === "unmatched") {
    return toEmptyOutcome("tv", searchResults)
  }
  return toResolvedEpisodeOutcome(show, searchResults, titledSearch.episode)
}

const lookupEpisodeArtworkByTitle = async ({
  adapter,
  show,
  searchResults,
  episodeTitle,
}: {
  readonly adapter: TmdbAdapter
  readonly show: TmdbSearchResult
  readonly searchResults: ReadonlyArray<TmdbSearchResult>
  readonly episodeTitle: string
}): Promise<MediaArtworkLookupOutcome | undefined> => {
  const titledSearch = await searchEpisodesByTitle(
    adapter,
    show.providerId,
    episodeTitle
  )
  if (titledSearch.kind === "failed") {
    return failedOutcome
  }
  return titledSearch.kind === "matched"
    ? toResolvedEpisodeOutcome(show, searchResults, titledSearch.episode)
    : undefined
}

const lookupEpisodeArtworkForShow = async ({
  adapter,
  show,
  searchResults,
  episodeNumber,
  episodeTitle,
  releaseSeasonNumber,
  requestedSeasonNumber,
}: EpisodeArtworkForShowRequest): Promise<MediaArtworkLookupOutcome> => {
  const hasRequestedSeason = requestedSeasonNumber !== undefined
  const canonical = hasRequestedSeason
    ? await toCanonicalTvCoordinates({
        adapter,
        providerId: show.providerId,
        seasonNumber: releaseSeasonNumber,
        episodeNumber,
      })
    : {
        kind: "resolved" as const,
        coordinates: { seasonNumber: releaseSeasonNumber, episodeNumber },
      }
  if (canonical.kind === "failed") {
    return failedOutcome
  }
  if (canonical.kind === "unmapped") {
    if (episodeTitle === undefined) {
      return toEmptyOutcome("tv", searchResults)
    }
    return lookupUnmappedEpisodeArtwork({
      adapter,
      show,
      searchResults,
      episodeTitle,
    })
  }
  const [seasonDetails, episode] = await Promise.all([
    hasRequestedSeason
      ? adapter.getTvSeasonDetails(
          show.providerId,
          canonical.coordinates.seasonNumber
        )
      : undefined,
    adapter.getTvEpisodeDetails({
      providerId: show.providerId,
      seasonNumber: canonical.coordinates.seasonNumber,
      episodeNumber: canonical.coordinates.episodeNumber ?? episodeNumber,
    }),
  ])
  if (episode.kind === "failure" && episode.failureKind !== "permanent") {
    return failedOutcome
  }
  if (
    seasonDetails?.kind === "failure" &&
    seasonDetails.failureKind !== "permanent"
  ) {
    return failedOutcome
  }
  if (episode.kind === "failure" && episodeTitle !== undefined) {
    const titleOutcome = await lookupEpisodeArtworkByTitle({
      adapter,
      show,
      searchResults,
      episodeTitle,
    })
    if (titleOutcome) {
      return titleOutcome
    }
  }
  const episodeMetadata = episode.kind === "success" ? episode.value : undefined
  const seasonPosterPath =
    seasonDetails?.kind === "success"
      ? seasonDetails.value?.posterPath
      : undefined
  return {
    status: "resolved",
    result: {
      posterPath: seasonPosterPath ?? show.posterPath,
      stillPath: episodeMetadata?.stillPath,
      episodeTitle: episodeMetadata?.title,
      identity: toIdentity(show),
      candidates: toCandidates("tv", searchResults),
    },
  }
}

const lookupEpisodeArtwork = async (
  adapter: TmdbAdapter,
  request: MediaArtworkRequest
): Promise<MediaArtworkLookupOutcome> => {
  const { episodeNumber } = request
  if (episodeNumber === undefined) {
    return emptyOutcome
  }
  const search = await searchTvSelectingByTitle(adapter, {
    title: request.title,
    year: request.year,
  })
  if (search.kind !== "success") {
    return failedOutcome
  }
  const searchResults = search.value ?? []
  const show = selectBestSearchResult(request.title, searchResults)
  if (!show) {
    return lookupEpisodeArtworkWithoutSelectedShow({
      adapter,
      request,
      episodeNumber,
      searchResults,
    })
  }
  const seasonResolution = await resolveEpisodeSeason(
    adapter,
    show,
    request.seasonNumber
  )
  if (seasonResolution.kind === "failed") {
    return failedOutcome
  }
  if (seasonResolution.kind === "show-only") {
    return toShowPosterOutcome(show, searchResults)
  }
  return lookupEpisodeArtworkForShow({
    adapter,
    show,
    searchResults,
    episodeNumber,
    episodeTitle: request.episodeTitle,
    releaseSeasonNumber: seasonResolution.seasonNumber,
    requestedSeasonNumber: request.seasonNumber,
  })
}

interface WorkLevelDetailsRequest {
  readonly adapter: TmdbAdapter
  readonly mediaKind: "movie" | "tv"
  readonly providerId: number
}

/**
 * Season and poster results borrow the work-level genre list and content
 * certification from the movie/show details so detail surfaces can render
 * them under the poster. A failed details pass keeps the poster-only result.
 */
const withWorkLevelDetails = async (
  { adapter, mediaKind, providerId }: WorkLevelDetailsRequest,
  result: MediaArtworkResult
): Promise<MediaArtworkResult> => {
  const details =
    mediaKind === "movie"
      ? await adapter.getMovieDetails(providerId)
      : await adapter.getTvDetails(providerId)
  if (details.kind !== "success" || !details.value) {
    return result
  }
  return {
    ...result,
    genres: details.value.genres,
    contentRating: details.value.contentRating,
  }
}

const lookupSeasonArtwork = async (
  adapter: TmdbAdapter,
  request: MediaArtworkRequest
): Promise<MediaArtworkLookupOutcome> => {
  if (request.seasonNumber === undefined) {
    return emptyOutcome
  }
  const search = await searchTvSelectingByTitle(adapter, {
    title: request.title,
    year: request.year,
  })
  if (search.kind !== "success") {
    return failedOutcome
  }
  const searchResults = search.value ?? []
  const show = selectBestSearchResult(request.title, searchResults)
  if (!show) {
    const subtitleSeason = await lookupSubtitleSeasonArtwork({
      adapter,
      title: request.title,
      results: searchResults,
    })
    return toSubtitleSeasonArtworkOutcome(subtitleSeason, searchResults)
  }
  const canonical = await toCanonicalTvCoordinates({
    adapter,
    providerId: show.providerId,
    seasonNumber: request.seasonNumber,
  })
  if (canonical.kind === "failed") {
    return failedOutcome
  }
  const canonicalSeasonNumber =
    canonical.kind === "resolved"
      ? canonical.coordinates.seasonNumber
      : request.seasonNumber
  const season = await adapter.getTvSeasonDetails(
    show.providerId,
    canonicalSeasonNumber
  )
  if (season.kind === "failure" && season.failureKind !== "permanent") {
    return failedOutcome
  }
  const seasonPosterPath =
    season.kind === "success" ? season.value?.posterPath : undefined
  return {
    status: "resolved",
    result: await withWorkLevelDetails(
      { adapter, mediaKind: "tv", providerId: show.providerId },
      {
        posterPath: seasonPosterPath ?? show.posterPath,
        identity: toIdentity(show),
        candidates: toCandidates("tv", searchResults),
      }
    ),
  }
}

const lookupTvArtwork = async (
  adapter: TmdbAdapter,
  request: MediaArtworkRequest
): Promise<MediaArtworkLookupOutcome> => {
  const search = await searchTvSelectingByTitle(adapter, {
    title: request.title,
    year: request.year,
    requireExactTitleMatch: request.requireExactTitleMatch,
  })
  if (search.kind !== "success") {
    return failedOutcome
  }
  const searchResults = search.value ?? []
  const show = selectBestSearchResult(request.title, searchResults, {
    requireExactTitleMatch: request.requireExactTitleMatch,
  })
  if (show) {
    return {
      status: "resolved",
      result: await withWorkLevelDetails(
        { adapter, mediaKind: "tv", providerId: show.providerId },
        {
          posterPath: show.posterPath,
          identity: toIdentity(show),
          candidates: toCandidates("tv", searchResults),
        }
      ),
    }
  }
  if (request.requireExactTitleMatch) {
    return toEmptyOutcome("tv", searchResults)
  }
  const subtitleSeason = await lookupSubtitleSeasonArtwork({
    adapter,
    title: request.title,
    results: searchResults,
  })
  return toSubtitleSeasonArtworkOutcome(subtitleSeason, searchResults)
}

const MAX_MOVIE_ALTERNATIVE_TITLE_LOOKUPS = 3

const selectDatedMovie = async (
  adapter: TmdbAdapter,
  title: string,
  candidates: ReadonlyArray<TmdbSearchResult>
): Promise<TmdbAdapterResult<TmdbSearchResult | undefined>> => {
  const exactMatches = candidates.filter(
    (candidate) => scoreSearchResultTitle(title, candidate) === 1
  )
  if (exactMatches.length > 1) {
    // Localized display titles can collide in the same year. Only resolve the
    // tie when the query uniquely matches a film's original title.
    const originalTitleMatches = exactMatches.filter(
      ({ originalTitle, providerId }) =>
        originalTitle &&
        scoreSearchResultTitle(title, { title: originalTitle, providerId }) ===
          1
    )
    return {
      kind: "success",
      value:
        originalTitleMatches.length === 1 ? originalTitleMatches[0] : undefined,
    }
  }
  if (
    exactMatches.length > 0 ||
    candidates.length > MAX_MOVIE_ALTERNATIVE_TITLE_LOOKUPS
  ) {
    return {
      kind: "success",
      value: exactMatches.length === 1 ? exactMatches[0] : undefined,
    }
  }

  // TMDB search can find a regional alias but only returns the canonical and
  // original titles. Check the provider's aliases before assigning artwork.
  const alternativeTitles = await Promise.all(
    candidates.map((candidate) =>
      adapter.getMovieAlternativeTitles(candidate.providerId)
    )
  )
  const matches: Array<TmdbSearchResult> = []
  for (const [index, response] of alternativeTitles.entries()) {
    if (response.kind !== "success") {
      if (response.kind === "failure" && response.failureKind === "permanent") {
        continue
      }
      return response
    }
    const candidate = candidates[index]
    if (
      candidate &&
      response.value.some(
        ({ title: alias }) =>
          scoreSearchResultTitle(title, {
            ...candidate,
            originalTitle: alias,
          }) === 1
      )
    ) {
      matches.push(candidate)
    }
  }
  return {
    kind: "success",
    value: matches.length === 1 ? matches[0] : undefined,
  }
}

const lookupMovieArtwork = async (
  adapter: TmdbAdapter,
  request: MediaArtworkRequest
): Promise<MediaArtworkLookupOutcome> => {
  const { title, year, requireExactTitleMatch } = request
  const search = await adapter.searchMovie(title, year)
  if (search.kind !== "success") {
    return failedOutcome
  }
  const candidates = search.value
  const datedCandidates = candidates.filter(
    (candidate) => candidate.year === year
  )
  if (year !== undefined && datedCandidates.length === 0) {
    // An unfiltered retry can populate the picker, but it cannot override the
    // movie year supplied by the filename.
    const unfilteredSearch = await adapter.searchMovie(title)
    return unfilteredSearch.kind === "success"
      ? toEmptyOutcome("movie", unfilteredSearch.value)
      : failedOutcome
  }
  const datedMovie =
    year === undefined
      ? undefined
      : await selectDatedMovie(adapter, title, datedCandidates)
  if (datedMovie && datedMovie.kind !== "success") {
    return failedOutcome
  }
  const movie =
    year === undefined
      ? selectBestSearchResult(title, candidates, { requireExactTitleMatch })
      : datedMovie?.value
  const artworkCandidates = year === undefined ? candidates : datedCandidates
  return movie
    ? {
        status: "resolved",
        result: await withWorkLevelDetails(
          { adapter, mediaKind: "movie", providerId: movie.providerId },
          {
            posterPath: movie.posterPath,
            identity: toIdentity(movie),
            candidates: toCandidates("movie", artworkCandidates),
          }
        ),
      }
    : toEmptyOutcome("movie", artworkCandidates)
}

type CollectionQueryOutcome =
  | { readonly status: "failed" }
  | { readonly status: "unverified" }
  | { readonly status: "verified"; readonly result: MediaArtworkResult }

const toCollectionNonSuccessOutcome = (
  result: Exclude<TmdbAdapterResult<unknown>, { readonly kind: "success" }>
): CollectionQueryOutcome =>
  result.kind === "failure" && result.failureKind === "permanent"
    ? { status: "unverified" }
    : { status: "failed" }

// Search results past the top few are weaker title matches, and each candidate
// costs a collection read, so only the best of these is read.
const COLLECTION_SEARCH_RESULT_LIMIT = 3

const ROMAN_PART_NUMBERS = new Map([
  ["i", "1"],
  ["ii", "2"],
  ["iii", "3"],
  ["iv", "4"],
  ["v", "5"],
  ["vi", "6"],
  ["vii", "7"],
  ["viii", "8"],
  ["ix", "9"],
  ["x", "10"],
])

// Release filenames often number a part in Roman numerals ("Part II") where
// TMDB uses digits ("Part 2"), so a part number compares as its digits.
const normalizeCollectionPartTitle = (value: string): string =>
  normalizeMediaTitle(value).replaceAll(
    /\bpart (i|ii|iii|iv|v|vi|vii|viii|ix|x)\b/g,
    (_match, numeral: string) =>
      `part ${ROMAN_PART_NUMBERS.get(numeral) ?? numeral}`
  )

// Allow ±1 year because release years differ across regions.
const isMemberPartOfCollection = (
  member: MediaArtworkCollectionMember,
  part: TmdbCollectionPart
): boolean => {
  const memberTitle = normalizeCollectionPartTitle(member.title)
  const titleMatches =
    memberTitle !== "" &&
    [part.title, part.originalTitle].some(
      (partTitle) =>
        partTitle !== undefined &&
        normalizeCollectionPartTitle(partTitle) === memberTitle
    )
  if (!titleMatches) {
    return false
  }
  return (
    member.year === undefined ||
    (part.year !== undefined && Math.abs(part.year - member.year) <= 1)
  )
}

// Every member must be a part; the collection may hold parts the folder lacks.
const isCollectionOfEveryMember = (
  collection: TmdbCollection,
  members: ReadonlyArray<MediaArtworkCollectionMember>
): boolean =>
  members.every((member) =>
    collection.parts.some((part) => isMemberPartOfCollection(member, part))
  )

const lookupCollectionForQuery = async (
  adapter: TmdbAdapter,
  query: string,
  members: ReadonlyArray<MediaArtworkCollectionMember>
): Promise<CollectionQueryOutcome> => {
  const search = await adapter.searchCollection(query)
  if (search.kind !== "success") {
    return toCollectionNonSuccessOutcome(search)
  }
  const candidate = selectBestSearchResult(
    query,
    search.value.slice(0, COLLECTION_SEARCH_RESULT_LIMIT)
  )
  if (!candidate) {
    return { status: "unverified" }
  }
  const details = await adapter.getCollection(candidate.providerId)
  if (details.kind !== "success") {
    return toCollectionNonSuccessOutcome(details)
  }
  const { value: collection } = details
  if (
    collection.posterPath === undefined ||
    !isCollectionOfEveryMember(collection, members)
  ) {
    return { status: "unverified" }
  }
  return {
    status: "verified",
    result: {
      posterPath: collection.posterPath,
      collection: {
        providerId: collection.providerId,
        title: collection.title,
      },
    },
  }
}

// Schema caps collectionQueries at 2, bounding lookups to 2 searches + 2 reads.
const lookupCollectionQueries = async (
  adapter: TmdbAdapter,
  queries: ReadonlyArray<string>,
  members: ReadonlyArray<MediaArtworkCollectionMember>
): Promise<MediaArtworkLookupOutcome> => {
  const [query, ...remainingQueries] = queries
  if (query === undefined) {
    return emptyOutcome
  }
  const outcome = await lookupCollectionForQuery(adapter, query, members)
  if (outcome.status === "failed") {
    return failedOutcome
  }
  if (outcome.status === "verified") {
    return { status: "resolved", result: outcome.result }
  }
  return lookupCollectionQueries(adapter, remainingQueries, members)
}

const lookupCollectionArtwork = (
  adapter: TmdbAdapter,
  request: MediaArtworkRequest
): Promise<MediaArtworkLookupOutcome> =>
  lookupCollectionQueries(
    adapter,
    request.collectionQueries ?? [],
    request.collectionMembers ?? []
  )

const lookupOutcome = (
  adapter: TmdbAdapter,
  request: MediaArtworkRequest
): Promise<MediaArtworkLookupOutcome> => {
  if (request.collectionMembers !== undefined) {
    return lookupCollectionArtwork(adapter, request)
  }
  if (request.providerId !== undefined) {
    return lookupArtworkById(adapter, request)
  }
  if (
    request.seasonNumber !== undefined &&
    request.episodeNumber !== undefined
  ) {
    return lookupEpisodeArtwork(adapter, request)
  }
  if (request.mediaKind === "tv" && request.episodeNumber !== undefined) {
    return lookupEpisodeArtwork(adapter, request)
  }
  if (request.seasonNumber !== undefined) {
    return lookupSeasonArtwork(adapter, request)
  }
  return request.mediaKind === "tv"
    ? lookupTvArtwork(adapter, request)
    : lookupMovieArtwork(adapter, request)
}

/**
 * Failed outcomes carry a marker so the browser can skip negative-caching a
 * transient provider outage, mirroring the colo cache's own policy.
 */
export const mediaArtworkOutcomeToResult = (
  outcome: MediaArtworkLookupOutcome
): MediaArtworkResult => {
  if (outcome.status === "resolved") {
    return outcome.result
  }
  if (outcome.status === "failed") {
    return { failed: true }
  }
  if (outcome.candidates) {
    return { candidates: outcome.candidates }
  }
  return {}
}

export const lookupMediaArtworkOutcomes = async (
  environment: MediaArtworkLookupEnvironment,
  requests: ReadonlyArray<MediaArtworkRequest>,
  dependencies: MediaArtworkLookupDependencies = {
    fetch: globalThis.fetch.bind(globalThis),
  }
): Promise<ReadonlyArray<MediaArtworkLookupOutcome>> => {
  const token = environment.TMDB_API_READ_ACCESS_TOKEN?.trim() || undefined
  if (!token || requests.length === 0) {
    return requests.map(() => emptyOutcome)
  }
  const adapter = createTmdbAdapter({ fetch: dependencies.fetch, token })
  return Promise.all(requests.map((request) => lookupOutcome(adapter, request)))
}

export const lookupMediaArtwork = async (
  environment: MediaArtworkLookupEnvironment,
  requests: ReadonlyArray<MediaArtworkRequest>,
  dependencies: MediaArtworkLookupDependencies = {
    fetch: globalThis.fetch.bind(globalThis),
  }
): Promise<ReadonlyArray<MediaArtworkResult>> => {
  const outcomes = await lookupMediaArtworkOutcomes(
    environment,
    requests,
    dependencies
  )
  return outcomes.map(mediaArtworkOutcomeToResult)
}
