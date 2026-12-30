import {
  Activity03Icon,
  Add01Icon,
  AirplayLineIcon,
  AlertCircleIcon,
  ApiIcon,
  Globe02Icon,
  GridViewIcon,
  HardDriveIcon,
  Key01Icon,
  Link02Icon,
  ModernTvIcon,
  PackageIcon,
  PlayIcon,
  Plug02Icon,
  Rocket01Icon,
  Settings01Icon,
  Video02Icon,
} from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"

const pageIconsBySlug = new Map<string, IconSvgElement>([
  ["start-guide", Rocket01Icon],
  ["android-tv", ModernTvIcon],
  ["saving-links", Add01Icon],
  ["library-views", GridViewIcon],
  ["opening-links", Video02Icon],
  ["remote-play", AirplayLineIcon],
  ["general", Settings01Icon],
  ["player", PlayIcon],
  ["plugins", Plug02Icon],
  ["proxy-keys", Globe02Icon],
  ["usage", Activity03Icon],
  ["storage", HardDriveIcon],
  ["security", Key01Icon],

  ["build", Rocket01Icon],
  ["deploy", PackageIcon],
  ["protocol", ApiIcon],
  ["extract", Link02Icon],
  ["errors", AlertCircleIcon],
])

export const assertDocumentationPageIcons = (slugs: ReadonlyArray<string>) => {
  const pageSlugs = new Set(slugs)
  const missingSlugs = [...pageSlugs].filter(
    (slug) => !pageIconsBySlug.has(slug)
  )
  const staleSlugs = [...pageIconsBySlug.keys()].filter(
    (slug) => !pageSlugs.has(slug)
  )

  if (missingSlugs.length > 0 || staleSlugs.length > 0) {
    throw new Error(
      [
        missingSlugs.length > 0
          ? `Documentation pages are missing icons: ${missingSlugs.join(", ")}`
          : undefined,
        staleSlugs.length > 0
          ? `Documentation icons have no page: ${staleSlugs.join(", ")}`
          : undefined,
      ]
        .filter((message) => message !== undefined)
        .join(". ")
    )
  }
}

export const getDocumentationPageIcon = (slug: string): IconSvgElement => {
  const icon = pageIconsBySlug.get(slug)
  if (!icon) {
    throw new Error(`Documentation page icon is missing: ${slug}`)
  }
  return icon
}
