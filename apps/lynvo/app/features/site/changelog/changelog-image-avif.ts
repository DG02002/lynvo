import { buildAvifSrcSet } from "../screenshot-avif"

const screenshots = import.meta.glob<string>("./images/**/*.webp", {
  eager: true,
  import: "default",
})
const avifCopies = import.meta.glob<string>("./images/**/*.avif", {
  eager: true,
  import: "default",
  query: "?url&no-inline",
})

export const getChangelogAvifSrcSet = (source: string): string | undefined => {
  const path = Object.keys(screenshots).find(
    (candidate) => screenshots[candidate] === source
  )
  return path && buildAvifSrcSet(avifCopies, path)
}
