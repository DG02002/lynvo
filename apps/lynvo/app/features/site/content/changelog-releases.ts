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

export interface ChangelogDateGroup {
  date: string
  dateTime: string
  slug: string
  type?: ChangelogType
  title: string
  description: ReadonlyArray<string>
  coverEntrySlug: string
  image: ChangelogImage
  chart: ChangelogChart | undefined
  entries: Array<ChangelogEntry>
}

const changelogReleaseDetails = {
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
      "The Library now opens in Gallery, links stay available through Extraction failures, and Plugin setup, proxy access, and task guides are easier to manage.",
  },
  "2026-08-31": {
    coverEntrySlug: "2026-08-31-library-list-and-hybrid-views",
    title: "Choose how to browse and track Plugin usage",
    description:
      "The Library now offers List and Gallery views, alongside clearer usage totals for Lynvo and Custom Plugin Servers.",
  },
  "2026-08-08": {
    coverEntrySlug: "2026-08-08-lynvo-saved-links-to-android-players",
    title: "More ways to save and play your links",
    description:
      "Choose an Android player for each link type, save supported URLs from Google Drive and OneDrive indexes, and send links to another signed-in device.",
  },
} satisfies Record<
  string,
  { coverEntrySlug: string; description: string; title: string }
>

type ChangelogReleaseDetails = {
  coverEntrySlug: string
  description: string
  title: string
}

const changelogTypeReleaseDetails = {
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
} satisfies Record<ChangelogType, Record<string, ChangelogReleaseDetails>>

const isChangelogReleaseDate = (
  dateTime: string
): dateTime is keyof typeof changelogReleaseDetails =>
  Object.hasOwn(changelogReleaseDetails, dateTime)

const getChangelogReleaseDetails = (dateTime: string, type?: ChangelogType) => {
  if (type) {
    return isChangelogReleaseDate(dateTime)
      ? changelogTypeReleaseDetails[type][dateTime]
      : undefined
  }

  return isChangelogReleaseDate(dateTime)
    ? changelogReleaseDetails[dateTime]
    : undefined
}

const groupEntriesByDate = (entries: Array<ChangelogEntry>) => {
  const groups: Array<
    Pick<ChangelogDateGroup, "date" | "dateTime" | "entries">
  > = []

  for (const entry of entries) {
    const lastGroup = groups.at(-1)
    if (lastGroup?.dateTime === entry.dateTime) {
      lastGroup.entries.push(entry)
    } else {
      groups.push({
        date: entry.date,
        dateTime: entry.dateTime,
        entries: [entry],
      })
    }
  }

  return groups.map((group): ChangelogDateGroup => {
    const [firstEntry] = group.entries
    const type = group.entries.every((entry) => entry.type === firstEntry.type)
      ? firstEntry.type
      : undefined
    const releaseDetails = getChangelogReleaseDetails(group.dateTime, type)
    const coverEntry = group.entries.find(
      (entry) => entry.slug === releaseDetails?.coverEntrySlug
    )
    const fallbackImageEntry = group.entries.find(
      (entry) => entry.coverImage ?? entry.image
    )
    const image =
      coverEntry?.coverImage ??
      coverEntry?.image ??
      firstEntry.coverImage ??
      firstEntry.image ??
      fallbackImageEntry?.coverImage ??
      fallbackImageEntry?.image
    if (!image) {
      throw new Error(`Changelog release ${group.dateTime} has no image.`)
    }

    return {
      date: group.date,
      dateTime: group.dateTime,
      entries: group.entries,
      type,
      slug: group.dateTime,
      title: releaseDetails?.title ?? firstEntry.title,
      description:
        releaseDetails === undefined
          ? firstEntry.description.slice(0, 1)
          : [releaseDetails.description],
      coverEntrySlug: releaseDetails?.coverEntrySlug ?? firstEntry.slug,
      image,
      chart: coverEntry?.chart,
    }
  })
}

export const getChangelogDateGroup = (
  slug: string | undefined,
  type?: ChangelogType
) => {
  if (!slug) {
    return undefined
  }

  const entry = changelogEntries.find((candidate) => candidate.slug === slug)
  if (entry && type !== undefined && entry.type !== type) {
    return undefined
  }
  const dateTime =
    entry?.dateTime ?? (getChangelogReleaseDetails(slug) ? slug : undefined)
  if (dateTime === undefined) {
    return undefined
  }

  const entries = changelogEntries.filter(
    (candidate) =>
      candidate.dateTime === dateTime &&
      (type === undefined || candidate.type === type)
  )
  return groupEntriesByDate(entries)[0]
}

export const getChangelogType = (
  value: string | undefined
): ChangelogType | undefined =>
  value === "general" || value === "plugin-server" ? value : undefined

export const getChangelogPostPath = (group: ChangelogDateGroup) =>
  `${sitePaths.changelog}/${group.slug}${group.type ? `?type=${group.type}` : ""}`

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

export const getChangelogTypeGroups = (type: ChangelogType) =>
  groupEntriesByDate(
    changelogEntries.filter((candidate) => candidate.type === type)
  )

export const allChangelogGroups = changelogTypes
  .flatMap(getChangelogTypeGroups)
  .toSorted((left, right) => right.dateTime.localeCompare(left.dateTime))

export const getChangelogPostSummary = (slug: string) => {
  const group = getChangelogDateGroup(slug)
  return group
    ? { title: group.title, description: group.description[0] }
    : undefined
}
