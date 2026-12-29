import { useEffect, useRef, useState } from "react"

import { getIsTvBroAndroidTv } from "~/lib/client-profile"
import {
  TMDB_IMAGE_BASE_URL,
  TMDB_POSTER_SRC_WIDTHS_PX,
  TMDB_STILL_SRC_WIDTHS_PX,
} from "~/lib/constants"
import { isDataSaverOn, prefersLessData } from "~/lib/prefers-less-data"
import { useReducedVisualEffects } from "~/lib/settings/reduced-visual-effects-preference"
import { cn } from "~/lib/utils"

export type TmdbImageType = "poster" | "still"

interface TmdbImageProps {
  readonly path: string | undefined
  readonly alt: string
  readonly sizes: string
  readonly width: number
  readonly height: number
  readonly imageType?: TmdbImageType
  readonly isPriority?: boolean
  readonly className?: string
  readonly pendingLabel?: string
}

const SLOW_IMAGE_MS = 500
const DEFAULT_WIDTH_PX = { poster: 342, still: 780 } as const
const SRC_WIDTHS_PX = {
  poster: TMDB_POSTER_SRC_WIDTHS_PX,
  still: TMDB_STILL_SRC_WIDTHS_PX,
} as const

const REDUCED_WIDTHS = { poster: [154, 185, 342], still: [300] } as const
const TV_WIDTHS = { poster: [342, 500, 780], still: [780, 1280] } as const
const getWidths = (type: TmdbImageType = "poster") => {
  if (isDataSaverOn()) {
    return REDUCED_WIDTHS[type]
  }
  return getIsTvBroAndroidTv() ? TV_WIDTHS[type] : SRC_WIDTHS_PX[type]
}

const getSources = (
  path: string,
  imageType: TmdbImageType = "poster",
  widths: ReadonlyArray<number> = getWidths(imageType)
) => {
  if (path.startsWith("http")) {
    return { src: path, srcSet: undefined }
  }
  const url = (width: number) => TMDB_IMAGE_BASE_URL + "/w" + width + path
  const fallback = widths.length === 1 ? widths[0] : DEFAULT_WIDTH_PX[imageType]
  return {
    src: url(fallback),
    srcSet:
      widths.length === 1
        ? undefined
        : widths.map((width) => url(width) + " " + width + "w").join(", "),
  }
}
const getFirstSource = (path: string, imageType: TmdbImageType): string =>
  getSources(path, imageType, REDUCED_WIDTHS[imageType].slice(-1)).src

const loadedSources = new Map<string, string>()
if (globalThis.document !== undefined) {
  for (const image of document.querySelectorAll<HTMLImageElement>(
    "[data-prerendered] [data-library] img"
  )) {
    const source = image.currentSrc || image.src
    if (source.startsWith(TMDB_IMAGE_BASE_URL + "/w")) {
      loadedSources.set(
        new URL(source).pathname.replace(/^\/t\/p\/w\d+/, ""),
        source
      )
    }
  }
}

interface PreloadTmdbImageOptions {
  readonly sizes: string
  readonly imageType: TmdbImageType
}

export const preloadTmdbImage = (
  path: string,
  { sizes, imageType }: PreloadTmdbImageOptions
): void => {
  const { src, srcSet = "" } = getSources(
    path,
    imageType,
    prefersLessData() && !getIsTvBroAndroidTv()
      ? REDUCED_WIDTHS[imageType]
      : undefined
  )
  Object.assign(new Image(), { sizes, srcset: srcSet, src })
}

const TmdbPicture = ({
  path,
  alt,
  sizes,
  width,
  height,
  imageType = "poster",
  isPriority = false,
  className,
  pendingLabel,
}: TmdbImageProps) => {
  const [shownPath, setShownPath] = useState<string>()
  const [isFading, setIsFading] = useState(false)
  const waitStartRef = useRef(0)
  useEffect(() => {
    waitStartRef.current = performance.now()
  }, [])
  const loadedSource = path && loadedSources.get(path)
  const preview =
    loadedSource ||
    (path && prefersLessData() ? getFirstSource(path, imageType) : undefined)
  const isShown = path !== undefined && shownPath === path

  const showImage = async (element: HTMLImageElement) => {
    await element.decode().catch(() => undefined)
    if (!path || !element.isConnected) {
      return
    }
    setIsFading(
      loadedSources.has(path) ||
        performance.now() - waitStartRef.current > SLOW_IMAGE_MS
    )
    loadedSources.set(path, element.currentSrc)
    setShownPath(path)
  }

  return (
    <>
      {!loadedSource && !isShown && (
        <span
          role={pendingLabel ? "status" : undefined}
          aria-label={pendingLabel}
          className="slow-image-pulse absolute inset-0 bg-foreground/10"
        />
      )}
      {preview && (
        <img
          src={preview}
          alt=""
          loading={loadedSource || isPriority ? "eager" : "lazy"}
          decoding="sync"
          className="absolute inset-0 size-full object-cover"
        />
      )}
      {path && (
        <img
          key={path}
          {...getSources(path, imageType)}
          sizes={sizes}
          alt={alt}
          width={width}
          height={height}
          className={cn(
            "relative size-full object-cover",
            !isShown && "opacity-0",
            isFading && "transition-opacity duration-200 ease-out",
            className
          )}
          loading={isPriority ? "eager" : "lazy"}
          fetchPriority={isPriority ? "high" : undefined}
          decoding="async"
          onLoad={(event) => void showImage(event.currentTarget)}
        />
      )}
    </>
  )
}

export const TmdbImage = ({ path, pendingLabel, ...props }: TmdbImageProps) => {
  if (useReducedVisualEffects() || isDataSaverOn()) {
    return path ? (
      <img
        key={path}
        {...getSources(path, props.imageType)}
        alt={props.alt}
        sizes={props.sizes}
        width={props.width}
        height={props.height}
        className={cn("relative size-full object-cover", props.className)}
        loading={props.isPriority ? "eager" : "lazy"}
        fetchPriority={props.isPriority ? "high" : undefined}
        decoding="async"
        onError={(event) => {
          event.currentTarget.hidden = true
        }}
      />
    ) : null
  }
  return path || pendingLabel ? (
    <TmdbPicture path={path} pendingLabel={pendingLabel} {...props} />
  ) : null
}
