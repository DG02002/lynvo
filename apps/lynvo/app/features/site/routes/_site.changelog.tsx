import { Accordion as AccordionPrimitive } from "@base-ui/react/accordion"
import { ChevronRightIcon, Share08Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Result, Schema } from "effect"
import { Fragment, useState } from "react"
import { data, Link, useParams, useSearchParams } from "react-router"

import {
  Accordion,
  AccordionContent,
  AccordionItem,
} from "~/components/ui/accordion"
import { Button } from "~/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs"
import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { sitePaths } from "~/lib/paths"
import { showErrorToast, showLinkCopiedToast } from "~/lib/toast-notifications"
import { cn } from "~/lib/utils"

import {
  changelogEntries,
  type ChangelogEntry,
  type ChangelogImage,
  type ChangelogParagraph,
  type ChangelogParagraphSegment,
  type ChangelogType,
  type ChangelogUpdateGroup,
  type ChangelogUpdateItem,
} from "../content/changelog-entries"
import { DocsZoomableFigure } from "../docs/screenshot-zoom"
import type { Route } from "./+types/_site.changelog"

const isChangelogRichParagraph = (
  paragraph: ChangelogParagraph
): paragraph is readonly ChangelogParagraphSegment[] => Array.isArray(paragraph)

const getChangelogParagraphKey = (paragraph: ChangelogParagraph) =>
  isChangelogRichParagraph(paragraph)
    ? paragraph
        .map((segment) => (segment.type === "text" ? segment.text : segment.to))
        .join("")
    : paragraph

interface ChangelogDateGroup {
  date: string
  dateTime: string
  slug: string
  type?: ChangelogType
  title: string
  description: readonly string[]
  coverEntrySlug: string
  image: ChangelogImage
  entries: ChangelogEntry[]
}

type ChangelogTab = ChangelogType | "all"
type ChangelogAreaTone = "success" | "warning" | "link" | "stable" | "neutral"

const changelogAreaTones = {
  Library: "success",
  Save: "link",
  Extraction: "warning",
  "Remote Play": "link",
  Player: "success",
  "Android TV": "stable",
  Settings: "link",
  Proxy: "warning",
  "Plugin Server": "stable",
  API: "stable",
  Docs: "link",
  Changelog: "neutral",
} satisfies Record<ChangelogUpdateItem["area"], ChangelogAreaTone>

const changelogTabSchema = Schema.Literals(["all", "general", "plugin-server"])

const INITIAL_ENTRY_COUNT = 5
const ENTRY_BATCH_SIZE = 5

const changelogTypes = ["general", "plugin-server"] as const

const changelogReleaseDetails = {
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

const groupEntriesByDate = (entries: ChangelogEntry[]) => {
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
    }
  })
}

const getChangelogDateGroup = (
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

const getChangelogType = (value: string | null): ChangelogType | undefined =>
  value === "general" || value === "plugin-server" ? value : undefined

const getChangelogPostPath = (group: ChangelogDateGroup) =>
  `${sitePaths.changelog}/${group.slug}${group.type ? `?type=${group.type}` : ""}`

const getSelectedTab = (value: string | null): ChangelogTab =>
  value === "general" || value === "plugin-server" ? value : "all"

const ChangelogImageView = ({
  hero = false,
  heroSpacing = false,
  image,
  linkTo,
  prioritizeFirstImage = false,
}: {
  hero?: boolean
  heroSpacing?: boolean
  image: ChangelogImage
  /** Opens this path instead of zooming, for list previews of a post. */
  linkTo?: string
  prioritizeFirstImage?: boolean
}) => {
  let figureClassName: string | undefined
  if (hero) {
    figureClassName = heroSpacing ? "my-8" : "my-0"
  }

  if (linkTo) {
    return (
      <figure className={cn("not-typeset my-10", figureClassName)}>
        <Link
          prefetch="intent"
          to={linkTo}
          className="block w-full overflow-hidden rounded-md border border-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <img
            src={image.src}
            alt={image.alt}
            width={image.width}
            height={image.height}
            loading={prioritizeFirstImage ? "eager" : "lazy"}
            fetchPriority={prioritizeFirstImage ? "high" : "auto"}
            className="h-auto w-full object-cover"
          />
        </Link>
      </figure>
    )
  }

  const figure = (
    <DocsZoomableFigure
      alt={image.alt}
      className={figureClassName}
      source={image.src}
      width={image.width}
      height={image.height}
      thumbnailClassName={hero ? undefined : "border-0"}
      loading={prioritizeFirstImage ? "eager" : "lazy"}
      fetchPriority={prioritizeFirstImage ? "high" : "auto"}
    />
  )

  return figure
}

const ChangelogCopy = ({
  description,
}: {
  description: readonly ChangelogParagraph[]
}) => {
  const duplicateKeys = new Map<string, number>()
  const nextKey = (scope: string, content: string) => {
    const base = `${scope}:${content}`
    const occurrence = duplicateKeys.get(base) ?? 0
    duplicateKeys.set(base, occurrence + 1)
    return `${base}:${occurrence}`
  }

  return (
    <div className="text-pretty">
      {description.map((paragraph) => (
        <p key={nextKey("paragraph", getChangelogParagraphKey(paragraph))}>
          {isChangelogRichParagraph(paragraph)
            ? paragraph.map((segment) => {
                const keyContent =
                  segment.type === "text" ? segment.text : segment.to
                const segmentKey = nextKey(
                  `segment-${segment.type}`,
                  keyContent
                )
                return segment.type === "text" ? (
                  <Fragment key={segmentKey}>{segment.text}</Fragment>
                ) : (
                  <Link
                    key={segmentKey}
                    prefetch="intent"
                    to={segment.to}
                    className="underline underline-offset-4"
                  >
                    {segment.label}
                  </Link>
                )
              })
            : paragraph}
        </p>
      ))}
    </div>
  )
}

const ChangelogDateGroupBody = ({
  group,
  entryHeadingLevel = "h2",
  summaryBeforeImage = false,
  prioritizeFirstImage = false,
  heroLinkTo,
}: {
  group: ChangelogDateGroup
  entryHeadingLevel?: "h2" | "h3"
  summaryBeforeImage?: boolean
  prioritizeFirstImage?: boolean
  heroLinkTo?: string
}) => {
  const EntryHeading = entryHeadingLevel
  const SectionHeading = entryHeadingLevel === "h2" ? "h3" : "h4"

  return (
    <>
      {summaryBeforeImage ? (
        <ChangelogCopy description={group.description} />
      ) : null}

      <ChangelogImageView
        image={group.image}
        hero
        heroSpacing={summaryBeforeImage}
        linkTo={heroLinkTo}
        prioritizeFirstImage={prioritizeFirstImage}
      />

      {summaryBeforeImage ? null : (
        <ChangelogCopy description={group.description} />
      )}

      {group.entries.map((entry) => (
        <section
          key={entry.slug}
          id={entry.slug}
          aria-label={`${entry.category}: ${entry.title}`}
          className="scroll-mt-24"
        >
          <EntryHeading>{entry.title}</EntryHeading>
          {entry.slug === group.coverEntrySlug || !entry.image ? null : (
            <ChangelogImageView image={entry.image} />
          )}
          <ChangelogCopy description={entry.description} />

          {entry.sections.map((section) => (
            <section key={section.title}>
              <SectionHeading>{section.title}</SectionHeading>
              <ChangelogCopy description={section.paragraphs} />
              {section.image ? (
                <ChangelogImageView image={section.image} />
              ) : null}
            </section>
          ))}
        </section>
      ))}
    </>
  )
}

const mergeChangelogUpdateGroups = (entries: readonly ChangelogEntry[]) => {
  const groups = new Map<
    ChangelogUpdateGroup["category"],
    ChangelogUpdateItem[]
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

const getChangelogTypeGroups = (type: ChangelogType) =>
  groupEntriesByDate(
    changelogEntries.filter((candidate) => candidate.type === type)
  )

// All lists every post from the type tabs, newest first; same-day posts keep
// the tab order because the sort is stable.
const allChangelogGroups = changelogTypes
  .flatMap(getChangelogTypeGroups)
  .toSorted((left, right) => right.dateTime.localeCompare(left.dateTime))

const ChangelogList = ({
  dateGroups,
  showSummariesOnly = false,
}: {
  dateGroups: readonly ChangelogDateGroup[]
  showSummariesOnly?: boolean
}) => {
  const [visibleCount, setVisibleCount] = useState(INITIAL_ENTRY_COUNT)
  const visibleGroups = dateGroups.slice(0, visibleCount)
  const hasMoreGroups = visibleCount < dateGroups.length

  return (
    <div className="changelog-timeline">
      {visibleGroups.map((group, groupIndex) => (
        <section
          key={getChangelogPostPath(group)}
          aria-label={`Changelog updates from ${group.date}`}
          className="changelog-timeline__group"
        >
          <aside
            className="changelog-timeline__date"
            data-current={groupIndex === 0}
          >
            <time dateTime={group.dateTime} className="block text-sm">
              {group.date}
            </time>
          </aside>

          <div className="changelog-timeline__posts">
            <article className="changelog-timeline__post">
              <h2 className="changelog-timeline__title mt-0">
                <Link prefetch="intent" to={getChangelogPostPath(group)}>
                  {group.title}
                </Link>
              </h2>
              <div className="typeset typeset-docs changelog-timeline__content">
                {showSummariesOnly ? (
                  <>
                    <ChangelogImageView
                      image={group.image}
                      hero
                      linkTo={getChangelogPostPath(group)}
                      prioritizeFirstImage={groupIndex === 0}
                    />
                    <ChangelogCopy description={group.description} />
                  </>
                ) : (
                  <>
                    <ChangelogDateGroupBody
                      group={group}
                      entryHeadingLevel="h3"
                      heroLinkTo={getChangelogPostPath(group)}
                      prioritizeFirstImage={groupIndex === 0}
                    />
                    <ChangelogUpdateGroups
                      groups={mergeChangelogUpdateGroups(group.entries)}
                    />
                  </>
                )}
              </div>
            </article>
          </div>
        </section>
      ))}

      {hasMoreGroups ? (
        <Button
          type="button"
          size="lg"
          className="mt-8 self-center"
          onClick={() =>
            setVisibleCount((current) => current + ENTRY_BATCH_SIZE)
          }
        >
          Load more
        </Button>
      ) : null}
    </div>
  )
}

const copyWithTextArea = (value: string) => {
  const textArea = document.createElement("textarea")
  textArea.value = value
  textArea.setAttribute("readonly", "")
  textArea.style.cssText = "position:fixed;left:-9999px;top:0"
  document.body.appendChild(textArea)

  try {
    textArea.focus()
    textArea.select()
    if (!document.execCommand("copy")) {
      throw new Error("Clipboard copy failed")
    }
  } finally {
    textArea.remove()
  }
}

const copyChangelogLink = async (group: ChangelogDateGroup) => {
  const url = new URL(
    getChangelogPostPath(group),
    window.location.origin
  ).toString()
  try {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(url)
      } catch {
        copyWithTextArea(url)
      }
    } else {
      copyWithTextArea(url)
    }

    showLinkCopiedToast()
  } catch {
    showErrorToast({ title: "Unable to copy the changelog link. Try again." })
  }
}

const shareChangelogPost = async (group: ChangelogDateGroup) => {
  if (navigator.share) {
    try {
      await navigator.share({
        title: group.title,
        url: new URL(
          getChangelogPostPath(group),
          window.location.origin
        ).toString(),
      })
      return
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return
      }
    }
  }

  await copyChangelogLink(group)
}

const ChangelogUpdateGroups = ({
  groups,
}: {
  groups: readonly ChangelogUpdateGroup[]
}) => (
  <section className="changelog-update-groups">
    <Accordion multiple variant="plain" className="w-full overflow-visible">
      {groups.map((group) => (
        <AccordionItem
          key={group.category}
          value={group.category}
          variant="borderless"
        >
          <AccordionPrimitive.Header className="flex">
            <AccordionPrimitive.Trigger
              data-slot="accordion-trigger"
              className="group/changelog-update-trigger relative flex flex-1 items-center justify-between gap-6 border border-transparent px-0 py-3 text-left text-base leading-6 font-medium transition-all outline-none hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-disabled:pointer-events-none aria-disabled:opacity-50"
            >
              {group.category}
              <HugeiconsIcon
                icon={ChevronRightIcon}
                strokeWidth={2}
                data-slot="accordion-trigger-icon"
                className="pointer-events-none size-4 shrink-0 text-muted-foreground transition-transform group-aria-expanded/changelog-update-trigger:rotate-90"
              />
            </AccordionPrimitive.Trigger>
          </AccordionPrimitive.Header>
          <AccordionContent>
            <ul className="mt-0">
              {group.items.map((item) => (
                <li key={item.text}>
                  <div className="changelog-update-item">
                    <span
                      className="changelog-area-badge"
                      data-tone={changelogAreaTones[item.area]}
                    >
                      <span
                        aria-hidden="true"
                        className="changelog-area-badge__dot"
                      />
                      <span className="changelog-area-badge__label">
                        {item.area}
                      </span>
                    </span>
                    <span>{item.text}</span>
                  </div>
                </li>
              ))}
            </ul>
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  </section>
)

const ChangelogPost = ({ group }: { group: ChangelogDateGroup }) => (
  <div className={cn(PAGE_GUTTER_CLASS, "w-full py-10 md:py-16")}>
    <div className="changelog-post-layout">
      <aside
        className="changelog-post__date text-sm leading-5"
        data-current="true"
      >
        <time dateTime={group.dateTime}>{group.date}</time>
      </aside>

      <article className="changelog-post">
        <Link
          prefetch="intent"
          to={sitePaths.changelog}
          className="mb-6 inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          Back to changelog
        </Link>
        <header className="changelog-post__header flex flex-wrap items-start gap-4">
          <h1 className="changelog-post__title mt-0 min-w-0 flex-1">
            {group.title}
          </h1>
          <Button
            type="button"
            variant="quiet"
            size="sm"
            className="mt-0 ms-auto h-8 min-h-11 shrink-0 md:min-h-0"
            aria-label="Share this changelog post"
            onClick={() => void shareChangelogPost(group)}
          >
            <HugeiconsIcon
              icon={Share08Icon}
              strokeWidth={1.5}
              className="me-1 size-5"
            />
            <span className="text-base font-normal">Share</span>
          </Button>
        </header>

        <div className="typeset typeset-docs changelog-post__content">
          <ChangelogDateGroupBody
            group={group}
            prioritizeFirstImage
            summaryBeforeImage
          />
          <ChangelogUpdateGroups
            groups={mergeChangelogUpdateGroups(group.entries)}
          />
        </div>
      </article>
    </div>
  </div>
)

const ChangelogPostNotFound = () => (
  <section className="typeset typeset-docs mx-auto flex min-h-[45dvh] w-full max-w-3xl flex-col items-start justify-center px-6 py-16">
    <Link
      prefetch="intent"
      to={sitePaths.changelog}
      className="mb-8 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
    >
      Back to changelog
    </Link>
    <h1 className="mt-0 text-docs-title font-semibold text-balance md:text-docs-title-lg">
      This changelog post couldn’t be found.
    </h1>
  </section>
)

export function loader({ params, request }: Route.LoaderArgs) {
  const type = getChangelogType(new URL(request.url).searchParams.get("type"))
  const postExists = getChangelogDateGroup(params.slug, type) !== undefined

  return data(
    { changelogPostExists: postExists },
    {
      status: params.slug !== undefined && !postExists ? 404 : 200,
    }
  )
}

export function meta({ location, params }: Route.MetaArgs) {
  const type = getChangelogType(
    new URLSearchParams(location.search).get("type")
  )
  const group = getChangelogDateGroup(params.slug, type)

  if (params.slug && !group) {
    return [{ title: "Changelog post not found | Lynvo" }]
  }

  if (group) {
    return [
      { title: group.title + " | Lynvo Changelog" },
      { name: "description", content: group.description[0] },
    ]
  }

  return [
    { title: "Changelog | Lynvo" },
    {
      name: "description",
      content: "What changed in Lynvo, newest first.",
    },
  ]
}

export default function Changelog() {
  const { slug } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const group = getChangelogDateGroup(
    slug,
    getChangelogType(searchParams.get("type"))
  )

  if (slug) {
    return group ? <ChangelogPost group={group} /> : <ChangelogPostNotFound />
  }

  const selectedTab = getSelectedTab(searchParams.get("type"))

  const handleTabChange = (value: string | number) => {
    const nextTab = Schema.decodeUnknownResult(changelogTabSchema)(value)
    if (Result.isSuccess(nextTab)) {
      setSearchParams(
        nextTab.success === "all" ? {} : { type: nextTab.success }
      )
    }
  }

  return (
    <div
      className={cn(
        PAGE_GUTTER_CLASS,
        "changelog-tabs-scope w-full py-12 md:py-24"
      )}
    >
      <header className="flex max-w-3xl flex-col gap-5">
        <h1 className="text-4xl font-normal text-balance md:text-6xl">
          Changelog
        </h1>
      </header>

      <Tabs
        value={selectedTab}
        onValueChange={handleTabChange}
        className="mt-8 gap-6 md:mt-10 md:gap-8"
      >
        <TabsList
          variant="text"
          aria-label="Changelog categories"
          className="w-fit max-w-full min-w-0 gap-4 sm:gap-6 md:gap-8"
        >
          <TabsTrigger value="all" className="h-11 min-w-0 flex-none sm:h-10">
            All
          </TabsTrigger>
          <TabsTrigger
            value="general"
            className="h-11 min-w-0 flex-none sm:h-10"
          >
            Product
          </TabsTrigger>
          <TabsTrigger
            value="plugin-server"
            className="h-11 min-w-0 flex-none sm:h-10"
          >
            Plugin Server
          </TabsTrigger>
        </TabsList>

        <section aria-label="Changelog updates">
          <TabsContent value="all">
            <ChangelogList dateGroups={allChangelogGroups} showSummariesOnly />
          </TabsContent>
          {changelogTypes.map((type) => (
            <TabsContent key={type} value={type}>
              <ChangelogList dateGroups={getChangelogTypeGroups(type)} />
            </TabsContent>
          ))}
        </section>
      </Tabs>
    </div>
  )
}
