import { useState } from "react"

import { Skeleton } from "~/components/ui/skeleton"
import {
  TMDB_IMAGE_BASE_URL,
  TMDB_POSTER_SRC_WIDTHS_PX,
  TMDB_STILL_SRC_WIDTHS_PX,
} from "~/lib/constants"
import { cn } from "~/lib/utils"

type TmdbImageType = "poster" | "still"

interface TmdbImageProps {
  readonly path: string | undefined
  readonly alt: string
  readonly sizes: string
  readonly width: number
  readonly height: number
  readonly imageType?: TmdbImageType
  readonly isPriority?: boolean
  readonly className?: string
}

const DEFAULT_WIDTH_PX = { poster: 342, still: 780 } as const
const SRC_WIDTHS_PX = {
  poster: TMDB_POSTER_SRC_WIDTHS_PX,
  still: TMDB_STILL_SRC_WIDTHS_PX,
} as const

const getSources = (path: string, imageType: TmdbImageType) =>
  path.startsWith("http")
    ? { src: path }
    : {
        src: `${TMDB_IMAGE_BASE_URL}/w${DEFAULT_WIDTH_PX[imageType]}${path}`,
        srcSet: SRC_WIDTHS_PX[imageType]
          .map((width) => `${TMDB_IMAGE_BASE_URL}/w${width}${path} ${width}w`)
          .join(", "),
      }

const loadedSources = new Map<string, string>()

const LoadingImage = ({
  path,
  alt,
  sizes,
  width,
  height,
  imageType = "poster",
  isPriority = false,
  className,
}: TmdbImageProps & { readonly path: string }) => {
  const [isLoaded, setIsLoaded] = useState(false)
  const preview = loadedSources.get(path)
  const showImage = (element: HTMLImageElement) => {
    loadedSources.set(path, element.currentSrc)
    setIsLoaded(true)
  }
  return (
    <>
      {!isLoaded &&
        (preview ? (
          <img
            src={preview}
            alt=""
            className="absolute inset-0 size-full object-cover"
          />
        ) : (
          <Skeleton className="absolute inset-0 size-full" />
        ))}
      <img
        ref={(element) => {
          if (element?.complete && element.naturalWidth > 0) {
            showImage(element)
          }
        }}
        {...getSources(path, imageType)}
        sizes={sizes}
        alt={alt}
        width={width}
        height={height}
        className={cn("relative size-full object-cover", className)}
        loading={isPriority ? "eager" : "lazy"}
        fetchPriority={isPriority ? "high" : undefined}
        decoding="async"
        onLoad={(event) => showImage(event.currentTarget)}
      />
    </>
  )
}

export const TmdbImage = ({ path, ...props }: TmdbImageProps) =>
  path ? <LoadingImage key={path} path={path} {...props} /> : null
