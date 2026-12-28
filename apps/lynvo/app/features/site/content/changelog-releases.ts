import { sitePaths } from "~/lib/paths"

import { changelogEntries } from "./changelog-entries"
import type {
  ChangelogChart,
  ChangelogEntry,
  ChangelogImage,
  ChangelogType,
  ChangelogUpdateGroup,
  ChangelogUpdateItem,
} from "./changelog-entries"

export const changelogTypes = ["general", "plugin-server"] as const

interface ChangelogPostDetails {
  readonly coverEntrySlug: string
  readonly description: string
  readonly title: string
}

export interface ChangelogPost extends ChangelogPostDetails {
  readonly path: string
  readonly date: string
  readonly dateTime: string
  readonly image: ChangelogImage
  readonly chart: ChangelogChart | undefined
  readonly entries: ReadonlyArray<ChangelogEntry>
}

const postSlugSuffixes: Readonly<Record<ChangelogType, string>> = {
  general: "",
  "plugin-server": "-plugin-server",
}

const changelogPostDetails: Readonly<
  Record<ChangelogType, Readonly<Record<string, ChangelogPostDetails>>>
> = {
  general: {
    "2026-12-28": {
      coverEntrySlug: "2026-12-28-faster-and-offline",
      title: "A faster Lynvo with tidier folders",
      description:
        "Select and delete inside folders, save only the video quality you want, and let Lynvo pick a working server. Pages open without waiting for a server, and your Library works offline.",
    },
    "2026-12-08": {
      coverEntrySlug: "2026-12-08-gallery-view-generally-available",
      title: "Gallery, guides, and more reliable link management",
      description:
        "The Library now opens in Gallery, Saved links stay available through Extraction failures, and Lynvo’s guides cover the current product flows.",
    },
    "2026-08-31": {
      coverEntrySlug: "2026-08-31-library-list-and-hybrid-views",
      title: "Choose how to browse your Library",
      description:
        "Choose List or Gallery for the Library, then browse saved movies and shows with Artwork from TMDB when available.",
    },
    "2026-08-08": {
      coverEntrySlug: "2026-08-08-lynvo-saved-links-to-android-players",
      title: "Save a link and open it on an Android player",
      description:
        "Save a supported URL, choose which Playable links to keep, then open a link in your configured Android player or send it to another signed-in device.",
    },
  },
  "plugin-server": {
    "2026-12-28": {
      coverEntrySlug: "2026-12-28-clear-source-errors-and-large-folders",
      title: "Clear reasons for failed links",
      description:
        "Lynvo says when a Source is the reason a link fails, keeps the files it could read from a large folder, and no longer counts Direct Media links.",
    },
    "2026-12-08": {
      coverEntrySlug: "2026-12-08-recognized-plugin-domains-and-retries",
      title: "Manage Plugin Domains, proxy access, and usage",
      description:
        "Add recognized Plugin Domains, choose which Custom Plugin Servers can use your proxy key, and review server-reported usage.",
    },
    "2026-08-31": {
      coverEntrySlug: "2026-08-31-plugin-server-shared-and-server-usage",
      title: "See usage for Lynvo and Custom Plugin Servers",
      description:
        "Settings > Usage shows the shared allowance for Lynvo Plugins separately from usage reported by each Custom Plugin Server.",
    },
    "2026-08-08": {
      coverEntrySlug:
        "2026-08-08-bhadoo-google-drive-onedrive-vercel-index-plugins",
      title: "Save from Bhadoo and OneDrive indexes",
      description:
        "The built-in Lynvo Plugin Server supports Bhadoo’s Google Drive Index and Spencerwooo’s OneDrive Vercel Index. Save an index page, then choose the Playable links returned by Extraction.",
    },
  },
}

const findCoverEntry = (
  entries: ReadonlyArray<ChangelogEntry>,
  coverEntrySlug: string
): ChangelogEntry => {
  const coverEntry = entries.find(({ slug }) => slug === coverEntrySlug)
  if (!coverEntry) {
    throw new Error(`Changelog entry ${coverEntrySlug} is missing.`)
  }
  return coverEntry
}

const createPost = (
  type: ChangelogType,
  dateTime: string,
  entries: Array<ChangelogEntry>
): ChangelogPost => {
  const details = changelogPostDetails[type][dateTime]
  if (!details) {
    throw new Error(`Changelog post ${dateTime} (${type}) has no title.`)
  }
  const coverEntry = findCoverEntry(entries, details.coverEntrySlug)
  const pictureEntry = [coverEntry, ...entries].find(
    (entry) => entry.coverImage ?? entry.image
  )
  const image = pictureEntry?.coverImage ?? pictureEntry?.image
  if (!image) {
    throw new Error(`Changelog post ${dateTime} (${type}) has no image.`)
  }
  return {
    ...details,
    chart: coverEntry.chart,
    date: coverEntry.date,
    dateTime,
    entries,
    image,
    path: `${sitePaths.changelog}/${dateTime}${postSlugSuffixes[type]}`,
  }
}

export const getChangelogTypePosts = (
  type: ChangelogType
): ReadonlyArray<ChangelogPost> =>
  Object.entries(
    Object.groupBy(
      changelogEntries.filter((entry) => entry.type === type),
      ({ dateTime }) => dateTime
    )
  ).map(([dateTime, entries = []]) => createPost(type, dateTime, entries))

export const allChangelogPosts = changelogTypes
  .flatMap(getChangelogTypePosts)
  .toSorted((left, right) => right.dateTime.localeCompare(left.dateTime))

export const findChangelogPost = (slug: string): ChangelogPost | undefined =>
  allChangelogPosts.find(
    ({ path }) => path === `${sitePaths.changelog}/${slug}`
  )

export const mergeChangelogUpdateGroups = (
  entries: ReadonlyArray<ChangelogEntry>
) => {
  const groups = new Map<
    ChangelogUpdateGroup["category"],
    Array<ChangelogUpdateItem>
  >()

  for (const entry of entries) {
    for (const group of entry.updates) {
      const items = groups.get(group.category)
      if (items) {
        items.push(...group.items)
      } else {
        groups.set(group.category, [...group.items])
      }
    }
  }

  return [...groups].map(([category, items]) => ({ category, items }))
}
