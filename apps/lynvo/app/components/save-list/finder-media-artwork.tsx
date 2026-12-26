import { useMemo } from "react"
import type { ReactNode } from "react"
import type { MediaArtworkRequest } from "~shared/api-contracts"

import {
  getCollectionArtworkRequest,
  getFolderCollectionMembers,
  getMediaArtworkRequest,
  getMediaEpisodeDisplayTitle,
  useMediaArtworkLookup,
} from "~/features/links/media-artwork"
import { TmdbImage } from "~/features/links/tmdb-image"
import type { ExtractedLink } from "~/features/links/types"
import { cn } from "~/lib/utils"

import {
  GALLERY_GROUP_EPISODE_STILL_SLOT_CLASS,
  MEDIA_LIST_EPISODE_STILL_SLOT_CLASS,
  MEDIA_LIST_EPISODE_STILL_CLASS,
  MEDIA_LIST_EPISODE_STILL_SIZES,
} from "./save-list-layout-constants"

interface FinderCollectionArtworkRequestOptions {
  readonly currentFolderLabel: string
  readonly currentLinks: ReadonlyArray<ExtractedLink>
  readonly isEnabled: boolean
}

export const useFinderCollectionArtworkRequest = ({
  currentFolderLabel,
  currentLinks,
  isEnabled,
}: FinderCollectionArtworkRequestOptions): MediaArtworkRequest | undefined => {
  const collectionArtworkRequest = useMemo(() => {
    if (!isEnabled) {
      return undefined
    }
    const collectionMembers = getFolderCollectionMembers(currentLinks)
    return collectionMembers
      ? getCollectionArtworkRequest(currentFolderLabel, collectionMembers)
      : undefined
  }, [currentFolderLabel, currentLinks, isEnabled])
  const lookup = useMediaArtworkLookup(collectionArtworkRequest)
  return lookup.artwork?.posterPath ? collectionArtworkRequest : undefined
}

interface FinderArtworkImageProps {
  readonly imagePath: string | undefined
  readonly imageType: "poster" | "still"
  readonly isLookupPending: boolean
  readonly isResolving: boolean
  readonly hasNoEpisodeStill: boolean
  readonly fallbackIcon: ReactNode
}

interface FinderEpisodeStillLookupState {
  readonly episodeDisplayTitle: string
  readonly imagePath: string | undefined
  readonly imageType: "poster" | "still"
  readonly isLookupPending: boolean
  readonly hasNoEpisodeStill: boolean
}

interface FinderArtworkLookupState {
  readonly imagePath: string | undefined
  readonly imageType: "poster" | "still"
  readonly isLookupPending: boolean
  readonly isResolved: boolean
  readonly episodeTitle: string | undefined
}

interface FinderArtworkDisplayProps {
  readonly label: string
  readonly fallbackIcon: ReactNode
  readonly isResolving: boolean
  readonly isDimmed: boolean
  readonly isWatched: boolean
  readonly imagePath: string | undefined
  readonly imageType: "poster" | "still"
  readonly isLookupPending: boolean
  readonly hasNoEpisodeStill?: boolean
}

const FinderArtworkImage = ({
  imagePath,
  imageType,
  isLookupPending,
  isResolving,
  hasNoEpisodeStill,
  fallbackIcon,
}: FinderArtworkImageProps) => {
  if (imagePath) {
    return (
      <TmdbImage
        path={imagePath}
        variant="wide-card"
        imageType={imageType}
        sizes={MEDIA_LIST_EPISODE_STILL_SIZES}
        alt=""
      />
    )
  }

  if (isLookupPending) {
    return (
      <span className="loading-skeleton-pulse absolute inset-0 size-full rounded-xl bg-muted" />
    )
  }

  if (isResolving) {
    return null
  }

  if (hasNoEpisodeStill) {
    return (
      <span className="px-3 text-center text-sm text-muted-foreground">
        No episode image
      </span>
    )
  }

  return fallbackIcon
}

// A still never falls back to the show or season poster: the same poster
// repeated down an episode list reads as a broken still.
export const useFinderArtwork = (
  artworkRequest: MediaArtworkRequest | undefined,
  preferredImageType: "poster" | "still"
): FinderArtworkLookupState => {
  const lookup = useMediaArtworkLookup(artworkRequest)
  const artwork = lookup.artwork ?? undefined
  const imagePath =
    preferredImageType === "poster" ? artwork?.posterPath : artwork?.stillPath
  // A failed or settled-empty lookup is no longer loading: the row shows its
  // fallback instead of a skeleton that would never resolve.
  const isLookupPending =
    artworkRequest !== undefined &&
    lookup.artwork === undefined &&
    !lookup.isFailed

  return {
    imagePath,
    imageType: preferredImageType,
    isLookupPending,
    // Candidates-only and failed results carry no identity; a resolved show does.
    isResolved: artwork?.identity !== undefined,
    episodeTitle: artwork?.episodeTitle,
  }
}

interface FinderEpisodeStillOptions {
  readonly isEnabled?: boolean
  readonly showYear?: number
}

export const useFinderEpisodeStill = (
  label: string,
  parentFolderName?: string,
  { isEnabled = true, showYear }: FinderEpisodeStillOptions = {}
): FinderEpisodeStillLookupState => {
  const artworkRequest = useMemo(
    () =>
      isEnabled
        ? getMediaArtworkRequest(label, parentFolderName, { showYear })
        : undefined,
    [isEnabled, label, parentFolderName, showYear]
  )
  const artwork = useFinderArtwork(artworkRequest, "still")

  return {
    imagePath: artwork.imagePath,
    imageType: artwork.imageType,
    isLookupPending: artwork.isLookupPending,
    // Only a request with a season and an episode makes the server look up
    // this episode. The server reports an episode title only when it found the
    // episode, so a resolved show whose episode is missing keeps the fallback
    // icon instead of claiming the episode has no image.
    hasNoEpisodeStill:
      artworkRequest?.seasonNumber !== undefined &&
      artworkRequest.episodeNumber !== undefined &&
      artwork.isResolved &&
      artwork.episodeTitle !== undefined &&
      artwork.imagePath === undefined,
    // The cleaned-up name is a guess for when TMDB has no episode title; until
    // TMDB answers, the real filename is the honest label.
    episodeDisplayTitle: artwork.isLookupPending
      ? label
      : getMediaEpisodeDisplayTitle(
          label,
          artwork.episodeTitle,
          parentFolderName
        ),
  }
}

export const FinderArtworkDisplay = ({
  label,
  fallbackIcon,
  isResolving,
  isDimmed,
  isWatched,
  imagePath,
  imageType,
  isLookupPending,
  hasNoEpisodeStill = false,
}: FinderArtworkDisplayProps) => {
  return (
    <span
      className={cn(
        MEDIA_LIST_EPISODE_STILL_CLASS,
        "relative",
        isDimmed && "opacity-60"
      )}
    >
      <span
        role="img"
        aria-label={[
          label,
          isWatched ? "Watched" : undefined,
          isDimmed ? "Expired" : undefined,
        ]
          .filter(Boolean)
          .join(", ")}
        className={cn(
          "relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl border border-foreground/15 bg-muted/60 shadow-depth-s",
          isWatched && "grayscale"
        )}
      >
        <FinderArtworkImage
          imagePath={imagePath}
          imageType={imageType}
          isLookupPending={isLookupPending}
          isResolving={isResolving}
          hasNoEpisodeStill={hasNoEpisodeStill}
          fallbackIcon={fallbackIcon}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 shadow-depth-gloss"
        />
      </span>
      {isResolving && (
        // The scrim freezes the stale still while the row re-resolves; the
        // row's shimmering title carries the "working" signal.
        <span
          aria-label={`Loading ${label}…`}
          className="absolute inset-0 rounded-xl bg-background/60"
          role="status"
        />
      )}
    </span>
  )
}

// Resolution changes the action, not the episode's responsive presentation.
export const EpisodeStillSlot = ({
  stackOnMobile,
  children,
  mobileFallback,
}: {
  readonly stackOnMobile: boolean
  readonly children: ReactNode
  readonly mobileFallback: ReactNode
}) => (
  <>
    <span
      className={
        stackOnMobile
          ? GALLERY_GROUP_EPISODE_STILL_SLOT_CLASS
          : MEDIA_LIST_EPISODE_STILL_SLOT_CLASS
      }
    >
      {children}
    </span>
    {!stackOnMobile && <span className="md:hidden">{mobileFallback}</span>}
  </>
)
