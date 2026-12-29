import type { MediaArtworkRequest } from "@lynvo/lynvo-plugin-server/artwork-contracts"
import type { SavedArtwork } from "~shared/api-contracts"

import { useMediaArtworkLookup } from "~/features/links/media-artwork"
import { TmdbImage } from "~/features/links/tmdb-image"
import { TMDB_LOGO_SHORT_SRC, TMDB_SITE_URL } from "~/lib/constants"
import { cn } from "~/lib/utils"

import { GALLERY_GROUP_ARTWORK_SIZES } from "./save-list-layout-constants"
import { SeasonArtworkFrame } from "./save-list-shared-layout"

interface SeasonArtworkPanelProps {
  readonly displayTitle: string
  readonly artworkRequest: MediaArtworkRequest | undefined
  readonly savedArtwork?: SavedArtwork
}

interface SeasonArtworkImageProps {
  readonly displayTitle: string
  readonly imagePath: string | undefined
  readonly imageType: "poster" | "still"
  readonly isArtworkPending: boolean
}

const SeasonArtworkImage = ({
  displayTitle,
  imagePath,
  imageType,
  isArtworkPending,
}: SeasonArtworkImageProps) => {
  if (imagePath || isArtworkPending) {
    return (
      <TmdbImage
        path={imagePath}
        pendingLabel={`Loading artwork for ${displayTitle}…`}
        isPriority
        imageType={imageType}
        sizes={GALLERY_GROUP_ARTWORK_SIZES}
        alt={`Artwork for ${displayTitle}`}
        width={342}
        height={513}
      />
    )
  }

  return (
    <div className="flex size-full items-center justify-center bg-muted text-sm text-muted-foreground">
      No poster found
    </div>
  )
}

export const SeasonArtworkPanel = ({
  displayTitle,
  artworkRequest,
  savedArtwork,
}: SeasonArtworkPanelProps) => {
  const { artwork, imagePath, imageType, isPending } = useMediaArtworkLookup(
    artworkRequest,
    savedArtwork
  )
  const artworkDisplayTitle = artwork?.collection?.title ?? displayTitle
  const genres = artwork?.genres
  const contentRating = artwork?.contentRating
  const displayContentRating =
    contentRating?.trim().toUpperCase() === "NR" ? undefined : contentRating
  const hasDetails = Boolean(genres?.length || displayContentRating)

  return (
    <div className="flex min-h-0 w-full flex-col">
      <div className="flex min-h-0 flex-col gap-3.75">
        <SeasonArtworkFrame>
          <SeasonArtworkImage
            displayTitle={artworkDisplayTitle}
            imagePath={imagePath}
            imageType={imageType}
            isArtworkPending={isPending}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 shadow-depth-gloss"
          />
        </SeasonArtworkFrame>
        <div
          className={cn(
            "flex shrink-0 flex-col gap-1",
            !hasDetails && "md:hidden"
          )}
        >
          <h1 className="text-center text-lg font-medium tracking-tight text-balance wrap-anywhere md:hidden">
            {displayTitle}
          </h1>
          {hasDetails ? (
            <div className="mx-auto flex w-full shrink-0 flex-wrap flex-row-reverse items-center justify-center gap-x-2 gap-y-1.5 md:-mx-2 md:w-[calc(100%+1rem)]">
              {displayContentRating ? (
                <span className="inline-flex max-w-full shrink-0 items-center rounded-sm border border-foreground/50 px-1 text-2xs font-medium leading-4 text-foreground">
                  {displayContentRating}
                </span>
              ) : null}
              {genres?.length ? (
                <span className="max-w-full shrink-0 text-center text-sm font-normal text-foreground md:text-base md:font-medium">
                  {genres.join(" · ")}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      {imagePath ? (
        <div className="flex shrink-0 justify-center pt-2 md:pt-4">
          <a
            data-nav-skip
            href={TMDB_SITE_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <img
              src={TMDB_LOGO_SHORT_SRC}
              alt="The Movie Database (TMDB)"
              width={123}
              height={16}
              className="h-3 w-auto md:h-4"
            />
          </a>
        </div>
      ) : null}
    </div>
  )
}
