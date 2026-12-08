import { Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useReducer,
  useRef,
  type ReactNode,
} from "react"
import type {
  MediaArtworkCandidate,
  MediaArtworkIdentity,
} from "~shared/api-contracts"

import { Spinner } from "~/components/spinner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "~/components/ui/input-group"
import { linkCopy } from "~/features/links/link-copy"
import {
  fetchMediaArtwork,
  getGalleryGroups,
  getMediaDisplayTitle,
} from "~/features/links/media-artwork"
import { TmdbImage } from "~/features/links/tmdb-image"
import type { LinkViewItem } from "~/features/links/types"
import { MEDIA_ARTWORK_SEARCH_DEBOUNCE_MS } from "~/lib/constants"

interface ArtworkDialogProps {
  readonly item: LinkViewItem | undefined
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly onSelect: (identity: MediaArtworkIdentity) => void
}

type ChangeArtworkDialogProps = Omit<ArtworkDialogProps, "onSelect"> & {
  readonly setArtwork?: (
    itemUrl: string,
    identity: MediaArtworkIdentity
  ) => void
}

interface ChangeArtworkDialogState {
  readonly query: string
  readonly candidates: readonly MediaArtworkCandidate[]
  readonly isSearching: boolean
  readonly didSearch: boolean
  readonly searchFailed: boolean
  readonly selectedCandidate: MediaArtworkCandidate | undefined
}

interface QueryChangedAction {
  readonly type: "query-changed"
  readonly query: string
}

interface SearchStartedAction {
  readonly type: "search-started"
}

interface SearchSucceededAction {
  readonly type: "search-succeeded"
  readonly candidates: readonly MediaArtworkCandidate[]
}

interface SearchFailedAction {
  readonly type: "search-failed"
}

interface SearchClearedAction {
  readonly type: "search-cleared"
}

interface DialogResetAction {
  readonly type: "dialog-reset"
}

interface CandidateSelectedAction {
  readonly type: "candidate-selected"
  readonly candidate: MediaArtworkCandidate
}

interface CandidateClearedAction {
  readonly type: "candidate-cleared"
}

interface ArtworkSearchControllerRef {
  current: AbortController | undefined
}

type SearchCompletionAction = SearchSucceededAction | SearchFailedAction

interface SearchCompletionOptions {
  readonly searchAbortController: ArtworkSearchControllerRef
  readonly abortController: AbortController
  readonly dispatch: (action: SearchCompletionAction) => void
  readonly action: SearchCompletionAction
}

type ChangeArtworkDialogAction =
  | QueryChangedAction
  | SearchStartedAction
  | SearchSucceededAction
  | SearchFailedAction
  | SearchClearedAction
  | DialogResetAction
  | CandidateSelectedAction
  | CandidateClearedAction

const initialChangeArtworkDialogState: ChangeArtworkDialogState = {
  query: "",
  candidates: [],
  isSearching: false,
  didSearch: false,
  searchFailed: false,
  selectedCandidate: undefined,
}

// oxlint-disable-next-line typescript/consistent-return -- The switch is exhaustive over ChangeArtworkDialogAction; strictNullChecks (TS2366) proves the fall-through is unreachable, so no path implicitly returns undefined.
const changeArtworkDialogReducer = (
  state: ChangeArtworkDialogState,
  action: ChangeArtworkDialogAction
): ChangeArtworkDialogState => {
  switch (action.type) {
    case "query-changed":
      return { ...state, query: action.query }
    case "search-started":
      return {
        ...state,
        isSearching: true,
        didSearch: true,
        searchFailed: false,
      }
    case "search-succeeded":
      return {
        ...state,
        candidates: action.candidates,
        isSearching: false,
        searchFailed: false,
      }
    case "search-failed":
      return {
        ...state,
        candidates: [],
        isSearching: false,
        searchFailed: true,
      }
    case "search-cleared":
      return { ...initialChangeArtworkDialogState, query: state.query }
    case "dialog-reset":
      return initialChangeArtworkDialogState
    case "candidate-selected":
      return { ...state, selectedCandidate: action.candidate }
    case "candidate-cleared":
      return { ...state, selectedCandidate: undefined }
  }
}

const getCandidateKey = (candidate: MediaArtworkCandidate): string =>
  `${candidate.mediaKind ?? "movie"}:${candidate.providerId}`

const getCandidateCaption = (candidate: MediaArtworkCandidate): string =>
  [
    candidate.mediaKind === "tv" ? "TV show" : "Movie",
    candidate.year === undefined ? "Year unavailable" : String(candidate.year),
  ].join(" · ")

// TMDB matches words literally: "dr dolittle" misses the film listed as
// "Doctor Dolittle", so the picker also searches the other spelling.
const TITLE_WORD_SPELLINGS: ReadonlyArray<readonly [string, string]> = [
  ["dr", "doctor"],
  ["mr", "mister"],
  ["st", "saint"],
  ["vs", "versus"],
  ["jr", "junior"],
  ["vol", "volume"],
  ["pt", "part"],
  ["&", "and"],
]

const getOtherSpelling = (word: string): string | undefined => {
  const bareWord = word.toLowerCase().replace(/\.$/u, "")
  for (const [short, long] of TITLE_WORD_SPELLINGS) {
    if (bareWord === short) {
      return long
    }
    if (bareWord === long) {
      return short
    }
  }
  return undefined
}

const getSearchQueryVariants = (query: string): readonly string[] => {
  const words = query.split(/\s+/u)
  const respelledWords = words.map((word) => getOtherSpelling(word) ?? word)
  const respelledQuery = respelledWords.join(" ")
  return respelledWords.some((word, index) => word !== words[index])
    ? [query, respelledQuery]
    : [query]
}

const normalizeCandidateTitle = (title: string): string =>
  title
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}&]+/gu, " ")
    .trim()

type ArtworkMediaKind = "movie" | "tv"

// Exact title matches for any spelling lead, dated releases before undated
// stubs, and within each tier the kind the card already is (a show's
// episodes rank the show above same-named movies). TMDB's own relevance
// order is kept otherwise.
const rankCandidates = (
  candidates: readonly MediaArtworkCandidate[],
  queryVariants: readonly string[],
  preferredKind: ArtworkMediaKind | undefined
): readonly MediaArtworkCandidate[] => {
  const exactTitles = new Set(queryVariants.map(normalizeCandidateTitle))
  const isExactMatch = (candidate: MediaArtworkCandidate) =>
    exactTitles.has(normalizeCandidateTitle(candidate.title))
  const getTier = (candidate: MediaArtworkCandidate) => {
    const kindPenalty =
      preferredKind !== undefined &&
      (candidate.mediaKind ?? "movie") !== preferredKind
        ? 1
        : 0
    if (!isExactMatch(candidate)) {
      return 4 + kindPenalty
    }
    return (candidate.year === undefined ? 2 : 0) + kindPenalty
  }
  return candidates.toSorted(
    (first, second) => getTier(first) - getTier(second)
  )
}

const getSearchQuery = (searchQuery: string): string | undefined => {
  const trimmedQuery = searchQuery.trim()
  return trimmedQuery || undefined
}

// Keep a chosen artwork title verbatim. Otherwise start from the title the
// Library card shows, which reads extracted filenames: a saved title can be a
// bare URL segment such as a file id.
const getPreferredMediaKind = (
  item: LinkViewItem | undefined
): ArtworkMediaKind | undefined =>
  item &&
  (item.metadata.artwork?.mediaKind ??
    getGalleryGroups([{ ...item, kind: "saved" }])[0]?.artworkRequest
      ?.mediaKind)

const getArtworkPrefillQuery = (item: LinkViewItem): string => {
  const savedTitle = item.title ?? ""
  return (
    item.metadata.artwork?.title ??
    getGalleryGroups([{ ...item, kind: "saved" }])[0]?.artworkRequest?.title ??
    getMediaDisplayTitle(savedTitle) ??
    savedTitle
  ).trim()
}

const startArtworkSearch = (
  searchAbortController: ArtworkSearchControllerRef
): AbortController => {
  searchAbortController.current?.abort()
  const abortController = new AbortController()
  searchAbortController.current = abortController
  return abortController
}

const dispatchSearchCompletion = ({
  searchAbortController,
  abortController,
  dispatch,
  action,
}: SearchCompletionOptions): void => {
  if (
    abortController.signal.aborted ||
    searchAbortController.current !== abortController
  ) {
    return
  }
  dispatch(action)
}

const getUniqueCandidates = (
  results: ReadonlyArray<{
    readonly candidates?: ReadonlyArray<MediaArtworkCandidate>
  }>
): readonly MediaArtworkCandidate[] => {
  const seenKeys = new Set<string>()
  const uniqueCandidates: MediaArtworkCandidate[] = []
  for (const result of results) {
    for (const candidate of result.candidates ?? []) {
      const key = getCandidateKey(candidate)
      if (!seenKeys.has(key)) {
        seenKeys.add(key)
        uniqueCandidates.push(candidate)
      }
    }
  }
  return uniqueCandidates
}

const fetchArtworkCandidates = async (
  query: string,
  preferredKind: ArtworkMediaKind | undefined,
  signal: AbortSignal
): Promise<readonly MediaArtworkCandidate[]> => {
  const queryVariants = getSearchQueryVariants(query)
  const response = await fetchMediaArtwork(
    queryVariants.flatMap((title) => [
      { title, mediaKind: "movie" as const },
      { title, mediaKind: "tv" as const },
    ]),
    signal
  )
  return rankCandidates(
    getUniqueCandidates(response.results),
    queryVariants,
    preferredKind
  )
}

interface CandidateGridProps {
  readonly candidates: readonly MediaArtworkCandidate[]
  readonly onSelectCandidate: (candidate: MediaArtworkCandidate) => void
}

const CandidateGrid = ({
  candidates,
  onSelectCandidate,
}: CandidateGridProps) => (
  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
    {candidates.map((candidate) => (
      <button
        key={getCandidateKey(candidate)}
        type="button"
        aria-label={`${candidate.title}${candidate.year ? ` (${candidate.year})` : ""}`}
        className="flex min-w-0 flex-col gap-2 rounded-2xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => onSelectCandidate(candidate)}
      >
        <span className="relative flex aspect-2/3 w-full items-center justify-center overflow-hidden rounded-2xl bg-muted ring-1 ring-foreground/10">
          {candidate.posterPath ? (
            <TmdbImage
              path={candidate.posterPath}
              variant="card"
              imageType="poster"
              sizes="(min-width: 1024px) 180px, (min-width: 640px) 25vw, 42vw"
              alt=""
              width={342}
              height={513}
            />
          ) : (
            <span className="px-4 text-center text-sm text-muted-foreground">
              No poster
            </span>
          )}
        </span>
        <span className="min-w-0 px-1 pb-1">
          <span className="line-clamp-2 text-sm font-medium leading-snug text-pretty">
            {candidate.title}
          </span>
          <span className="mt-1 block text-xs text-muted-foreground tabular-nums">
            {getCandidateCaption(candidate)}
          </span>
        </span>
      </button>
    ))}
  </div>
)

interface ArtworkSearchResultsProps {
  readonly candidates: readonly MediaArtworkCandidate[]
  readonly isSearching: boolean
  readonly didSearch: boolean
  readonly searchFailed: boolean
  readonly onSelectCandidate: (candidate: MediaArtworkCandidate) => void
}

const ARTWORK_SEARCH_COPY = {
  searching: "Searching for artwork…",
  failed: "Search failed",
  empty: "No matches found",
  found: (count: number) =>
    `Found ${count} artwork result${count === 1 ? "" : "s"}.`,
} as const

const SEARCH_SKELETON_KEYS = ["a", "b", "c", "d", "e", "f", "g", "h"]

const CandidateGridSkeleton = () => (
  <div
    aria-hidden="true"
    className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4"
  >
    {SEARCH_SKELETON_KEYS.map((key) => (
      <span
        key={key}
        className="loading-skeleton-pulse aspect-2/3 w-full rounded-2xl bg-muted"
      />
    ))}
  </div>
)

const ArtworkSearchResults = ({
  candidates,
  isSearching,
  didSearch,
  searchFailed,
  onSelectCandidate,
}: ArtworkSearchResultsProps) => {
  let searchStatus: string | undefined
  if (isSearching) {
    searchStatus = ARTWORK_SEARCH_COPY.searching
  } else if (searchFailed) {
    searchStatus = ARTWORK_SEARCH_COPY.failed
  } else if (didSearch && candidates.length === 0) {
    searchStatus = ARTWORK_SEARCH_COPY.empty
  } else if (didSearch) {
    searchStatus = ARTWORK_SEARCH_COPY.found(candidates.length)
  }

  let resultsContent: ReactNode = null
  if (candidates.length > 0) {
    // Earlier results stay while a new search runs so the grid does not
    // collapse on every keystroke.
    resultsContent = (
      <CandidateGrid
        candidates={candidates}
        onSelectCandidate={onSelectCandidate}
      />
    )
  } else if (isSearching) {
    resultsContent = <CandidateGridSkeleton />
  } else if (!didSearch) {
    resultsContent = (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
        <p className="font-medium">Search for a movie or TV show</p>
        <p className="max-w-md text-sm text-muted-foreground text-pretty">
          Type a title to see matching artwork from TMDB.
        </p>
      </div>
    )
  } else {
    resultsContent = (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
        <p className="font-medium">
          {searchFailed
            ? ARTWORK_SEARCH_COPY.failed
            : ARTWORK_SEARCH_COPY.empty}
        </p>
        <p className="max-w-md text-sm text-muted-foreground text-pretty">
          {searchFailed
            ? "Check your connection and try again."
            : "Try the original title, remove the year, or check the spelling."}
        </p>
      </div>
    )
  }

  return (
    <>
      <div className="sr-only" role="status">
        {searchStatus}
      </div>
      {/* The padding keeps poster rings and focus rings inside the scroll
          area's clip. */}
      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto p-1">
        {resultsContent}
      </div>
    </>
  )
}

const ArtworkDialog = ({
  item,
  open,
  onOpenChange,
  onSelect,
}: ArtworkDialogProps) => {
  const [state, dispatch] = useReducer(
    changeArtworkDialogReducer,
    initialChangeArtworkDialogState
  )
  const itemKey = item?.id ?? item?.url
  const itemRef = useRef(item)
  const searchAbortController = useRef<AbortController | undefined>(undefined)
  const scheduledSearch = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  )
  const cancelScheduledSearch = () => {
    clearTimeout(scheduledSearch.current)
    scheduledSearch.current = undefined
  }
  const abortActiveSearch = useEffectEvent(() => {
    cancelScheduledSearch()
    searchAbortController.current?.abort()
  })

  useEffect(() => {
    itemRef.current = item
  }, [item])

  const search = useCallback(
    async (
      searchQuery: string,
      preferredKind: ArtworkMediaKind | undefined
    ) => {
      const query = getSearchQuery(searchQuery)
      if (!query) {
        return
      }
      const abortController = startArtworkSearch(searchAbortController)
      dispatch({ type: "search-started" })
      try {
        const candidates = await fetchArtworkCandidates(
          query,
          preferredKind,
          abortController.signal
        )
        dispatchSearchCompletion({
          searchAbortController,
          abortController,
          dispatch,
          action: { type: "search-succeeded", candidates },
        })
      } catch {
        dispatchSearchCompletion({
          searchAbortController,
          abortController,
          dispatch,
          action: {
            type: "search-failed",
          },
        })
      }
    },
    []
  )

  useEffect(() => {
    const currentItem = itemRef.current
    const currentItemKey = currentItem?.id ?? currentItem?.url
    if (!open || !currentItem || currentItemKey !== itemKey) {
      abortActiveSearch()
      return undefined
    }
    dispatch({ type: "dialog-reset" })
    const prefillQuery = getArtworkPrefillQuery(currentItem)
    if (prefillQuery) {
      // Prefill and run the search so the picker opens with candidates
      // for the title Lynvo already parsed.
      dispatch({ type: "query-changed", query: prefillQuery })
      void search(prefillQuery, getPreferredMediaKind(currentItem))
    }
    return () => abortActiveSearch()
  }, [open, itemKey, search])

  const handleQueryChange = (query: string) => {
    dispatch({ type: "query-changed", query })
    cancelScheduledSearch()
    if (getSearchQuery(query) === undefined) {
      searchAbortController.current?.abort()
      dispatch({ type: "search-cleared" })
      return
    }
    searchAbortController.current?.abort()
    scheduledSearch.current = setTimeout(() => {
      scheduledSearch.current = undefined
      void search(query, getPreferredMediaKind(itemRef.current))
    }, MEDIA_ARTWORK_SEARCH_DEBOUNCE_MS)
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          size="wide"
          className="flex h-[min(90vh,52rem)] w-full max-w-[calc(100%-2rem)] flex-col overflow-hidden sm:max-w-4xl"
        >
          <DialogHeader className="w-full min-w-0 shrink-0">
            <DialogTitle size="lg">
              <span className="block pr-10 text-balance">
                {linkCopy.actions.changeArtwork}
              </span>
            </DialogTitle>
            <DialogDescription>
              Search TMDB (The Movie Database) and choose the movie or TV show
              that matches this saved link.
            </DialogDescription>
          </DialogHeader>
          <form
            className="shrink-0"
            onSubmit={(event) => {
              event.preventDefault()
              cancelScheduledSearch()
              void search(state.query, getPreferredMediaKind(itemRef.current))
            }}
          >
            <InputGroup variant="url">
              <InputGroupAddon className="mr-1.5">
                <HugeiconsIcon
                  icon={Search01Icon}
                  aria-hidden="true"
                  className="size-5"
                />
              </InputGroupAddon>
              <InputGroupInput
                variant="url"
                value={state.query}
                onChange={(event) => handleQueryChange(event.target.value)}
                aria-label="Search title"
                placeholder="Search by title"
                autoFocus
              />
              {state.isSearching ? (
                <InputGroupAddon align="inline-end">
                  <Spinner aria-hidden="true" />
                </InputGroupAddon>
              ) : null}
            </InputGroup>
          </form>
          <ArtworkSearchResults
            candidates={state.candidates}
            isSearching={state.isSearching}
            didSearch={state.didSearch}
            searchFailed={state.searchFailed}
            onSelectCandidate={(candidate) =>
              dispatch({ type: "candidate-selected", candidate })
            }
          />
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={state.selectedCandidate !== undefined}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            dispatch({ type: "candidate-cleared" })
          }
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Use this artwork?</AlertDialogTitle>
            <AlertDialogDescription>
              This will replace the artwork for this saved link.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {state.selectedCandidate ? (
            <div className="flex items-center gap-4">
              <div className="w-24 shrink-0 overflow-hidden rounded-xl bg-muted ring-1 ring-foreground/10">
                <TmdbImage
                  path={state.selectedCandidate.posterPath}
                  variant="card"
                  imageType="poster"
                  alt=""
                  width={185}
                  height={278}
                />
              </div>
              <div className="min-w-0">
                <p className="font-medium text-pretty">
                  {state.selectedCandidate.title}
                </p>
                <p className="mt-1 text-sm text-muted-foreground tabular-nums">
                  {getCandidateCaption(state.selectedCandidate)}
                </p>
              </div>
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!state.selectedCandidate) {
                  return
                }
                const { posterPath: _posterPath, ...identity } =
                  state.selectedCandidate
                onSelect(identity)
                dispatch({ type: "candidate-cleared" })
                onOpenChange(false)
              }}
            >
              Use artwork
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

const ChangeArtworkDialog = ({
  item,
  open,
  onOpenChange,
  setArtwork,
}: ChangeArtworkDialogProps) => (
  <ArtworkDialog
    item={item}
    open={open}
    onOpenChange={onOpenChange}
    onSelect={(identity) => {
      if (item) {
        setArtwork?.(item.url, identity)
      }
    }}
  />
)

export { ChangeArtworkDialog }
