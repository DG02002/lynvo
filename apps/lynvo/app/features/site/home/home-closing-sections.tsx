import { Link, useRouteLoaderData } from "react-router"

import { buttonVariants } from "~/components/ui/button"
import {
  changelogEntries,
  getChangelogEntryPath,
} from "~/features/site/content/changelog-entries"
import {
  FREE_PLAN,
  formatPlanCount,
} from "~/features/site/pricing/pricing-content"
import { useViewTransition } from "~/lib/client-profile"
import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { authPaths, savePaths, sitePaths } from "~/lib/paths"
import { cn } from "~/lib/utils"

import { HOME_SECTION_PY_CLASS } from "./home-sections"

const HOME_CHANGELOG_ENTRY_COUNT = 3

const quietLinkClassName =
  "rounded-sm text-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"

// The row keeps the gutter on its left and runs to the screen edge on its
// right, so the timeline continues off screen. The left padding and scroll
// padding repeat PAGE_GUTTER_CLASS, which cannot be split per side. Below md the
// row scrolls and snaps; from md it is a static row that the screen edge cuts.
const CHANGELOG_ROW_CLASS =
  "home-changelog-row overflow-x-auto pl-6 pr-6 scroll-pl-6 lg:pl-8 lg:pr-8 lg:scroll-pl-8 xl:pl-10 xl:pr-10 xl:scroll-pl-10 max-md:snap-x max-md:snap-mandatory md:overflow-hidden"

export const HomeChangelogSection = () => {
  const viewTransition = useViewTransition()
  const latestEntries = changelogEntries.slice(0, HOME_CHANGELOG_ENTRY_COUNT)

  return (
    <section className={cn("bg-background", HOME_SECTION_PY_CLASS)}>
      <div className="flex flex-col gap-12">
        <div
          className={cn(
            PAGE_GUTTER_CLASS,
            "flex flex-wrap items-end justify-between gap-6"
          )}
        >
          <h2 className="text-4xl font-normal text-foreground md:text-5xl">
            Changelog
          </h2>
          <Link
            to={sitePaths.changelog}
            prefetch="intent"
            viewTransition={viewTransition}
            className={quietLinkClassName}
          >
            View all →
          </Link>
        </div>

        <div className={CHANGELOG_ROW_CLASS}>
          <ol className="relative flex w-max gap-8 before:absolute before:inset-x-0 before:top-1 before:h-px before:bg-border before:content-['']">
            {latestEntries.map((entry, entryIndex) => (
              <li
                key={entry.slug}
                className="relative w-[72vw] shrink-0 snap-start pt-7 md:w-[28vw] md:max-w-96"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-0 left-0 size-2.5 rounded-full",
                    entryIndex === 0 ? "bg-warning" : "bg-foreground"
                  )}
                />
                <Link
                  to={getChangelogEntryPath(entry)}
                  prefetch="intent"
                  viewTransition={viewTransition}
                  className="group flex flex-col gap-2 rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                >
                  <time
                    dateTime={entry.dateTime}
                    className="font-mono text-xs tracking-wider text-muted-foreground uppercase"
                  >
                    {entry.date}
                  </time>
                  <span className="text-lg text-foreground underline-offset-4 group-hover:underline">
                    {entry.title}
                  </span>
                  <span className="line-clamp-1 text-sm text-muted-foreground">
                    {entry.description[0]}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}

const freePlanFacts = [
  {
    value: `${FREE_PLAN.storageMegabytes} MB`,
    label: "Storage",
  },
  {
    value: formatPlanCount(FREE_PLAN.savedLinks),
    label: "Saved links",
  },
  {
    value: formatPlanCount(FREE_PLAN.pluginServerMonthlyRequests),
    label: "Plugin Server requests a month",
  },
  {
    value: formatPlanCount(FREE_PLAN.pluginServerDailyRequests),
    label: "Plugin Server requests a day",
  },
]

export const HomePricingSection = () => {
  const viewTransition = useViewTransition()

  return (
    <section className={cn("bg-background", HOME_SECTION_PY_CLASS)}>
      <div className={cn(PAGE_GUTTER_CLASS, "flex w-full flex-col gap-12")}>
        <h2 className="text-4xl font-normal text-foreground md:text-5xl">
          Free plan
        </h2>

        <dl className="grid grid-cols-2 gap-x-6 gap-y-10 sm:gap-x-8 lg:grid-cols-4">
          {freePlanFacts.map((fact) => (
            <div key={fact.label} className="flex flex-col-reverse gap-2">
              <dt className="text-sm text-muted-foreground">{fact.label}</dt>
              <dd className="text-4xl font-normal text-foreground md:text-5xl">
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>

        <Link
          to={sitePaths.pricing}
          prefetch="intent"
          viewTransition={viewTransition}
          className={cn(quietLinkClassName, "w-fit")}
        >
          Compare plans →
        </Link>
      </div>
    </section>
  )
}

export const HomeClosingSection = () => {
  const viewTransition = useViewTransition()
  const rootData = useRouteLoaderData<{ user: { email: string } | null }>(
    "root"
  )
  const isSignedIn = Boolean(rootData?.user)

  return (
    <section className={cn("bg-background", HOME_SECTION_PY_CLASS)}>
      <div
        className={cn(
          PAGE_GUTTER_CLASS,
          "mx-auto flex w-full max-w-3xl flex-col items-center gap-10 text-center"
        )}
      >
        <h2 className="text-balance text-3xl font-normal text-foreground sm:text-4xl md:text-6xl">
          Open your links on your TV.
        </h2>
        {isSignedIn ? (
          <Link
            to={savePaths.root}
            prefetch="intent"
            viewTransition={viewTransition}
            className={buttonVariants({ size: "lg" })}
          >
            Open your Library
          </Link>
        ) : (
          <Link
            to={authPaths.signIn}
            prefetch="intent"
            viewTransition={viewTransition}
            className={buttonVariants({ size: "lg" })}
          >
            Continue with Google
          </Link>
        )}
      </div>
    </section>
  )
}
