import { Accordion as AccordionPrimitive } from "@base-ui/react/accordion"
import { choices } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import {
  ChevronRightIcon,
  Share08Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Fragment, useState } from "react"

import { AnimatedStateIcon } from "~/components/animated-state-icon"
import { Link } from "~/components/app-link"
import { AvifPicture } from "~/components/avif-picture"
import { useCopyFeedback } from "~/components/links/use-copy-feedback"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
} from "~/components/ui/accordion"
import { Button } from "~/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs"
import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { copyText } from "~/lib/copy-text"
import { useAppNavigate } from "~/lib/navigation"
import { sitePaths } from "~/lib/paths"
import { cn } from "~/lib/utils"

import "~/typeset.css"

import { ChangelogChartView } from "../changelog/changelog-chart"
import { getChangelogAvifSrcSet } from "../changelog/changelog-image-avif"
import type {
  ChangelogImage,
  ChangelogParagraph,
  ChangelogParagraphSegment,
  ChangelogType,
  ChangelogUpdateGroup,
  ChangelogUpdateItem,
} from "../content/changelog-entries"
import {
  allChangelogGroups,
  changelogTypes,
  getChangelogDateGroup,
  getChangelogPostPath,
  getChangelogType,
  getChangelogTypeGroups,
  mergeChangelogUpdateGroups,
} from "../content/changelog-releases"
import type { ChangelogDateGroup } from "../content/changelog-releases"
import { DocsZoomableFigure } from "../docs/screenshot-zoom"

const isChangelogRichParagraph = (
  paragraph: ChangelogParagraph
): paragraph is ReadonlyArray<ChangelogParagraphSegment> =>
  Array.isArray(paragraph)

const getChangelogParagraphKey = (paragraph: ChangelogParagraph) =>
  isChangelogRichParagraph(paragraph)
    ? paragraph
        .map((segment) => (segment.type === "text" ? segment.text : segment.to))
        .join("")
    : paragraph

const CHANGELOG_IMAGE_SIZES = "(min-width: 64rem) 56rem, 100vw"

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

const changelogTabSchema = choices(["all", "general", "plugin-server"])

const INITIAL_ENTRY_COUNT = 5
const ENTRY_BATCH_SIZE = 5

const getSelectedTab = (value: string | undefined): ChangelogTab =>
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
  linkTo?: string
  prioritizeFirstImage?: boolean
}) => {
  let figureClassName: string | undefined
  if (hero) {
    figureClassName = heroSpacing ? "my-8" : "my-0"
  }

  const avifSrcSet = getChangelogAvifSrcSet(image.src)

  if (linkTo) {
    return (
      <figure className={cn("not-typeset my-10", figureClassName)}>
        <Link
          to={linkTo}
          className="block w-full overflow-hidden rounded-md border border-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <AvifPicture
            avifSrcSet={avifSrcSet}
            sizes={CHANGELOG_IMAGE_SIZES}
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
      avifSrcSet={avifSrcSet}
      sizes={CHANGELOG_IMAGE_SIZES}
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

const ChangelogHero = ({
  group: { chart, image },
  spaced = false,
  linkTo,
  prioritizeFirstImage = false,
}: {
  group: ChangelogDateGroup
  spaced?: boolean
  linkTo?: string
  prioritizeFirstImage?: boolean
}) => {
  if (!chart) {
    return (
      <ChangelogImageView
        image={image}
        hero
        heroSpacing={spaced}
        linkTo={linkTo}
        prioritizeFirstImage={prioritizeFirstImage}
      />
    )
  }
  return (
    <ChangelogChartView chart={chart} className={spaced ? "my-8" : "mb-8"} />
  )
}

const ChangelogCopy = ({
  description,
}: {
  description: ReadonlyArray<ChangelogParagraph>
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

      <ChangelogHero
        group={group}
        spaced={summaryBeforeImage}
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

const ChangelogList = ({
  dateGroups,
  showSummariesOnly = false,
}: {
  dateGroups: ReadonlyArray<ChangelogDateGroup>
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
                <Link to={getChangelogPostPath(group)}>{group.title}</Link>
              </h2>
              <div className="typeset typeset-docs changelog-timeline__content">
                {showSummariesOnly ? (
                  <>
                    <ChangelogHero
                      group={group}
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

const getChangelogPostUrl = (group: ChangelogDateGroup): string =>
  new URL(getChangelogPostPath(group), window.location.origin).toString()

const shareOrCopy = async (
  group: ChangelogDateGroup,
  copy: () => Promise<void>
): Promise<void> => {
  if (navigator.share) {
    try {
      await navigator.share({
        title: group.title,
        url: getChangelogPostUrl(group),
      })
      return
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return
      }
    }
  }
  await copy()
}

const ChangelogShareButton = ({
  group,
}: {
  readonly group: ChangelogDateGroup
}) => {
  const { isCopied, copyLink } = useCopyFeedback(() =>
    copyText(getChangelogPostUrl(group))
  )
  return (
    <Button
      type="button"
      variant="quiet"
      size="sm"
      className="mt-0 ms-auto h-8 min-h-11 shrink-0 md:min-h-0"
      aria-label={
        isCopied ? "Changelog link copied" : "Share this changelog post"
      }
      onClick={() => void shareOrCopy(group, copyLink)}
    >
      <AnimatedStateIcon stateKey={isCopied ? "copied" : "share"}>
        <HugeiconsIcon
          icon={isCopied ? Tick02Icon : Share08Icon}
          strokeWidth={1.5}
          className="me-1 size-5"
        />
      </AnimatedStateIcon>
      <span className="text-base font-normal">
        {isCopied ? "Copied" : "Share"}
      </span>
    </Button>
  )
}

const ChangelogUpdateGroups = ({
  groups,
}: {
  groups: ReadonlyArray<ChangelogUpdateGroup>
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
        <header className="changelog-post__header flex flex-wrap items-start gap-4">
          <h1 className="changelog-post__title mt-0 min-w-0 flex-1">
            {group.title}
          </h1>
          <ChangelogShareButton group={group} />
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

export const ChangelogPage = ({
  slug,
  type: requestedType,
}: {
  slug: string | undefined
  type: string | undefined
}) => {
  const navigate = useAppNavigate()
  const group = getChangelogDateGroup(slug, getChangelogType(requestedType))

  if (slug) {
    return group ? <ChangelogPost group={group} /> : <ChangelogPostNotFound />
  }

  const selectedTab = getSelectedTab(requestedType)

  const handleTabChange = (value: string | number) => {
    const nextTab = changelogTabSchema.decode(value)
    if (nextTab.ok) {
      void navigate(
        nextTab.success === "all"
          ? sitePaths.changelog
          : `${sitePaths.changelog}?type=${nextTab.success}`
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
