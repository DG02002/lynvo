import {
  buildAvifSrcSet,
  SCREENSHOT_HEIGHT,
  SCREENSHOT_WIDTH,
} from "../screenshot-avif"

export type DocumentationImageExtension = "webp"

const screenshots = import.meta.glob<string>("./images/*.webp", {
  eager: true,
  import: "default",
  query: "?url&no-inline",
})
const avifCopies = import.meta.glob<string>("./images/*.avif", {
  eager: true,
  import: "default",
  query: "?url&no-inline",
})

const getScreenshotPath = (name: string): string => `./images/${name}.webp`

export const getDocumentationImageAsset = (name: string) => {
  const path = getScreenshotPath(name)
  const source = screenshots[path]
  return source
    ? {
        source,
        avifSrcSet: buildAvifSrcSet(avifCopies, path),
        width: SCREENSHOT_WIDTH,
        height: SCREENSHOT_HEIGHT,
      }
    : undefined
}

export const getDocumentationImageExtension = (
  name: string
): DocumentationImageExtension | undefined =>
  screenshots[getScreenshotPath(name)] ? "webp" : undefined
