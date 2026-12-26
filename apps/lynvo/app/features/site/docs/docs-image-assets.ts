import { buildAvifSrcSet } from "../screenshot-avif"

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
    ? { source, avifSrcSet: buildAvifSrcSet(avifCopies, path) }
    : undefined
}

export const getDocumentationImageExtension = (
  name: string
): DocumentationImageExtension | undefined =>
  screenshots[getScreenshotPath(name)] ? "webp" : undefined
