import { ArrowRight01Icon, ChevronRightIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { ReactNode } from "react"

import { Link } from "~/components/app-link"
import { MobilePageOutline } from "~/components/mobile-page-outline"
import { PageTableOfContents } from "~/components/page-table-of-contents"
import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { getLinkPreload } from "~/lib/prefers-less-data"
import { cn } from "~/lib/utils"

import "~/typeset.css"

import { docsCatalog } from "./docs-catalog"
import { DocsPageActions } from "./docs-page-actions"
import type { DocumentationSectionKey } from "./docs-sections"
import { DocsSidebarContents } from "./docs-sidebar-contents"

const docsContentGridClassName =
  "mx-auto grid w-full max-w-[80rem] gap-0 lg:grid-cols-[minmax(0,1fr)_15rem] lg:grid-rows-[auto_1fr]"

const lastModifiedDateFormatter = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
  year: "numeric",
})

export const DocsShell = ({
  section,
  currentSlug,
  children,
}: {
  section: DocumentationSectionKey
  currentSlug?: string
  children: ReactNode
}) => (
  <div className="docs-shell w-full lg:flex">
    <aside className="sticky top-16 hidden h-[calc(100svh-4rem)] w-72 shrink-0 flex-col self-start overflow-y-auto border-r border-border px-5 py-7 lg:flex xl:w-80 xl:px-6">
      <DocsSidebarContents
        groups={docsCatalog.getGroups(section)}
        currentSlug={currentSlug}
      />
    </aside>

    <div className="min-w-0 flex-1">{children}</div>
  </div>
)

const PageNavigation = ({
  page,
  label,
  direction,
}: {
  page: DocumentationPage
  label: string
  direction: "previous" | "next"
}) => (
  <Link
    to={page.url}
    preload={getLinkPreload()}
    className={`group flex min-w-0 flex-col gap-1 text-sm tracking-tight transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
      direction === "next" ? "items-end text-right" : "items-start"
    }`}
  >
    <span className="text-xs text-muted-foreground">{label}</span>
    <span className="inline-flex min-w-0 items-center gap-2 font-medium text-foreground">
      {direction === "previous" && (
        <HugeiconsIcon
          icon={ArrowRight01Icon}
          aria-hidden="true"
          className="size-4 shrink-0 rotate-180"
        />
      )}
      <span className="truncate">{page.navLabel}</span>
      {direction === "next" && (
        <HugeiconsIcon
          icon={ArrowRight01Icon}
          aria-hidden="true"
          className="size-4 shrink-0"
        />
      )}
    </span>
  </Link>
)

export const DocsDocumentLayout = ({
  context,
  children,
  headings,
  lastModified,
}: {
  context: DocumentationPageContext
  children: ReactNode
  headings: ReadonlyArray<DocumentationHeading>
  lastModified?: string
}) => {
  return (
    <DocsShell section={context.section} currentSlug={context.page.slug}>
      <MobilePageOutline
        headings={headings}
        targetId="docs-content"
        revealAfterSelector="#docs-page-introduction"
        className="-mb-10 lg:hidden"
      />

      <div className={docsContentGridClassName}>
        <div className={cn(PAGE_GUTTER_CLASS, "min-w-0 pb-4 pt-8 lg:pt-12")}>
          <header
            id="docs-page-introduction"
            className="mx-auto flex max-w-3xl flex-col gap-5"
          >
            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 items-center gap-2 text-sm"
            >
              <span className="shrink-0 text-muted-foreground">
                {context.group}
              </span>
              <HugeiconsIcon
                icon={ChevronRightIcon}
                aria-hidden="true"
                className="size-3.5 shrink-0 text-muted-foreground"
                strokeWidth={1.5}
              />
              <span
                aria-current="page"
                className="truncate font-medium text-foreground"
              >
                {context.page.navLabel}
              </span>
            </nav>
            <h1 className="min-w-0 text-docs-title font-semibold text-balance md:text-docs-title-lg">
              {context.page.title}
            </h1>
            <div className="flex justify-start">
              <DocsPageActions page={context.page} />
            </div>
          </header>
        </div>

        <div className="hidden lg:row-span-2 lg:block">
          <aside className="sticky top-16 h-[calc(100svh-4rem)] overflow-y-auto py-12 pl-2 pr-4">
            <PageTableOfContents headings={headings} targetId="docs-content" />
          </aside>
        </div>

        <article className={cn(PAGE_GUTTER_CLASS, "min-w-0 pb-16 pt-4")}>
          <div className="mx-auto max-w-3xl">
            <div
              id="docs-content"
              className="typeset typeset-docs docs-content"
            >
              {children}
            </div>

            {lastModified && (
              <p className="mt-12 text-xs leading-4 text-muted-foreground">
                Last updated{" "}
                <time dateTime={lastModified}>
                  {lastModifiedDateFormatter.format(
                    new Date(`${lastModified}T00:00:00Z`)
                  )}
                </time>
              </p>
            )}

            {(context.previous || context.next) && (
              <nav
                aria-label="Documentation pages"
                className="mt-12 grid grid-cols-2 gap-3 border-t border-border pt-6"
              >
                {context.previous ? (
                  <PageNavigation
                    page={context.previous}
                    label="Previous"
                    direction="previous"
                  />
                ) : (
                  <span />
                )}
                {context.next && (
                  <PageNavigation
                    page={context.next}
                    label="Next"
                    direction="next"
                  />
                )}
              </nav>
            )}
          </div>
        </article>
      </div>
    </DocsShell>
  )
}
