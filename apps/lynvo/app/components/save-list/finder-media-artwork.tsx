import type { MediaArtworkRequest } from "@lynvo/lynvo-plugin-server/artwork-contracts"
import { useMemo } from "react"
import type { ReactNode } from "react"

import {
  getCollectionArtworkRequest,
  getArtworkTitle,
  getFolderCollectionMembers,
  getMediaArtworkRequest,
  getMediaEpisodeDisplayTitle,
  getSavedEpisodeArtwork,
  getSingleMovieIdentity,
  useMediaArtworkLookup,
} from "~/features/links/media-artwork"
import type { ListedShow } from "~/features/links/media-artwork"
import { TmdbImage } from "~/features/links/tmdb-image"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"
import { cn } from "~/lib/utils"

import { GalleryCardArtworkGloss } from "./gallery-card-artwork-frame"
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

interface FinderMovieArtworkOptions {
  readonly item: LinkViewItem
  readonly isEnabled: boolean
}

export const useFinderMovieArtwork = ({
  item,
  isEnabled,
}: FinderMovieArtworkOptions) => {
  const movie = useMemo(() => {
    const identity = isEnabled ? getSingleMovieIdentity(item) : undefined
    const { artwork } = item.metadata
    return (
      identity && {
        displayTitle: identity.displayTitle,
        artworkRequest: {
          mediaKind: "movie" as const,
          title: artwork?.title ?? identity.requestTitle,
          year: artwork?.year ?? identity.year,
          providerId: artwork?.providerId,
        },
      }
    )
  }, [isEnabled, item])
  const { artwork, imagePath } = useMediaArtworkLookup(
    movie?.artworkRequest,
    item.artwork
  )
  return movie && imagePath
    ? {
        artworkRequest: movie.artworkRequest,
        displayTitle: getArtworkTitle(movie.displayTitle, artwork),
      }
    : undefined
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
  if (imagePath || isLookupPending) {
    return (
      <TmdbImage
        path={imagePath}
        pendingLabel="Loading artwork…"
        imageType={imageType}
        sizes={MEDIA_LIST_EPISODE_STILL_SIZES}
        alt=""
        width={780}
        height={439}
      />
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
export const useFinderArtwork = (
  artworkRequest: MediaArtworkRequest | undefined,
  preferredImageType: "poster" | "still",
  saved?: ReturnType<typeof getSavedEpisodeArtwork>
): FinderArtworkLookupState => {
  const { artwork, isPending } = useMediaArtworkLookup(artworkRequest, saved)
  const imagePath =
    preferredImageType === "poster" ? artwork?.posterPath : artwork?.stillPath

  return {
    imagePath,
    imageType: preferredImageType,
    isLookupPending: isPending,
    isResolved: artwork?.identity !== undefined,
    episodeTitle: artwork?.episodeTitle,
  }
}

interface FinderEpisodeStillOptions {
  readonly isEnabled?: boolean
  readonly show?: ListedShow
}

export const useFinderEpisodeStill = (
  label: string,
  parentFolderName?: string,
  { isEnabled = true, show }: FinderEpisodeStillOptions = {}
): FinderEpisodeStillLookupState => {
  const { title, year, providerId, knownShowId } = show ?? {}
  const artworkRequest = useMemo(
    () =>
      isEnabled
        ? getMediaArtworkRequest(label, parentFolderName, {
            show: { title, year, providerId, knownShowId },
          })
        : undefined,
    [isEnabled, knownShowId, label, parentFolderName, providerId, title, year]
  )
  const artwork = useFinderArtwork(
    artworkRequest,
    "still",
    getSavedEpisodeArtwork(show, artworkRequest)
  )

  return {
    imagePath: artwork.imagePath,
    imageType: artwork.imageType,
    isLookupPending: artwork.isLookupPending,
    hasNoEpisodeStill:
      artworkRequest?.seasonNumber !== undefined &&
      artworkRequest.episodeNumber !== undefined &&
      artwork.isResolved &&
      artwork.episodeTitle !== undefined &&
      artwork.imagePath === undefined,
    episodeDisplayTitle:
      artwork.isLookupPending && artwork.episodeTitle === undefined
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
        data-watched-artwork={isWatched || undefined}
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
        <GalleryCardArtworkGloss />
      </span>
      {isResolving && (
        <span
          aria-label={`Loading ${label}…`}
          className="absolute inset-0 rounded-xl bg-background/60"
          role="status"
        />
      )}
    </span>
  )
}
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
