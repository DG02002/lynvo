import { getAvifSrcSet } from "~/lib/avif"

import screenshotFrameSpec from "./screenshot-frame-spec.json"

const DESKTOP_IMAGE_WIDTH = 2940
const PHONE_MEDIA_QUERY = "(max-width: 639px)"
const PHONE_VARIANT_WIDTHS = [480, 640, 960]

// Phone captures are 412 CSS px at DPR 3 (see the phone context in
// scripts/screenshot-manifest.json).
const PHONE_IMAGE_WIDTH = 1236

type HomeScreenshotPictureProps = {
  // Desktop capture name without the theme suffix, e.g. "library-view-list".
  // Phone captures are "<name>-phone" and the dark theme appends "-dark".
  name: string
  theme: "light" | "dark"
  alt: string
  desktopHeight: number
  phoneHeight: number
  desktopSizes: string
  phoneSizes: string
  fetchPriority?: "high"
}

const getDesktopSrcSet = (imagePath: string) =>
  [
    ...screenshotFrameSpec.responsiveImageWidths.map(
      (width) => `${imagePath}-${width}.webp ${width}w`
    ),
    `${imagePath}.webp ${DESKTOP_IMAGE_WIDTH}w`,
  ].join(", ")

// One theme of a screenshot. The light and dark pictures are both rendered and
// the inactive one is hidden with CSS, so switching theme never re-renders.
export const HomeScreenshotPicture = ({
  name,
  theme,
  alt,
  desktopHeight,
  phoneHeight,
  desktopSizes,
  phoneSizes,
  fetchPriority,
}: HomeScreenshotPictureProps) => {
  const suffix = theme === "dark" ? "-dark" : ""
  const desktopPath = `/images/homepage/${name}${suffix}`
  const phonePath = `/images/homepage/${name}-phone${suffix}`

  return (
    <picture
      className={theme === "dark" ? "hidden dark:block" : "block dark:hidden"}
    >
      <source
        type="image/avif"
        media={PHONE_MEDIA_QUERY}
        width={PHONE_IMAGE_WIDTH}
        height={phoneHeight}
        sizes={phoneSizes}
        srcSet={getAvifSrcSet(phonePath, PHONE_IMAGE_WIDTH)}
      />
      <source
        media={PHONE_MEDIA_QUERY}
        width={PHONE_IMAGE_WIDTH}
        height={phoneHeight}
        sizes={phoneSizes}
        srcSet={[
          ...PHONE_VARIANT_WIDTHS.map(
            (width) => `${phonePath}-${width}.webp ${width}w`
          ),
          `${phonePath}.webp ${PHONE_IMAGE_WIDTH}w`,
        ].join(", ")}
      />
      <source
        type="image/avif"
        sizes={desktopSizes}
        srcSet={getAvifSrcSet(desktopPath, DESKTOP_IMAGE_WIDTH)}
      />
      <img
        alt={alt}
        className="block h-auto w-full"
        decoding="async"
        draggable={false}
        fetchPriority={fetchPriority}
        height={desktopHeight}
        loading="lazy"
        sizes={desktopSizes}
        src={`${desktopPath}.webp`}
        srcSet={getDesktopSrcSet(desktopPath)}
        width={DESKTOP_IMAGE_WIDTH}
      />
    </picture>
  )
}
