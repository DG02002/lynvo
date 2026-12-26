import interLatinExtendedFontUrl from "@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url"
import { ArrowUpRight01Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useEffect, useRef, useState } from "react"
import type { ComponentProps } from "react"
import { Link } from "react-router"

import { PluginIcon } from "~/components/plugin-icon"
import { buttonVariants } from "~/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table"
import {
  FREE_PLAN,
  formatPlanCount,
} from "~/features/site/pricing/pricing-content"
import { PricingFaq } from "~/features/site/pricing/pricing-faq"
import {
  MOBILE_PRICING_CONTROLS_HEIGHT_PX,
  PAGE_GUTTER_CLASS,
} from "~/lib/constants"
import { authPaths, policyPaths, sitePaths } from "~/lib/paths"
import { DIRECT_MEDIA_ICON } from "~/lib/plugin-icons"
import type { CSSVariableStyle } from "~/lib/style"
import { useViewTransition } from "~/lib/use-client-profile"
import { cn } from "~/lib/utils"

import type { Route } from "./+types/_site.pricing"

// The mobile spacer must match the fixed bottom controls exactly, so its
// height stays bound to MOBILE_PRICING_CONTROLS_HEIGHT_PX through a custom
// property instead of a hard-coded utility.
type MobilePricingSpacerStyle =
  CSSVariableStyle<"--mobile-pricing-controls-height">

const freePlanFeatures = [
  `${FREE_PLAN.pluginServerMonthlyRequests} Lynvo Plugin Server requests per month`,
  `${FREE_PLAN.pluginServerDailyRequests} Lynvo Plugin Server requests per day`,
  `${FREE_PLAN.storageMegabytes} MB of storage for up to ${formatPlanCount(FREE_PLAN.savedLinks)} saved links`,
  "Access to supported Lynvo Plugins",
  "Custom Plugin Server support",
  "Real-time sync",
  "Open links in Android players and use Remote Play",
]

const planCardClassName = "self-start"

interface PlanDetail {
  feature: string
  allowance: string
  icon?: ComponentProps<typeof PluginIcon>["icon"]
}

const planDetailSections = [
  {
    title: "Account",
    details: [
      {
        feature: "Price",
        allowance: `₹${FREE_PLAN.priceRupeesPerMonth} per month`,
      },
      {
        feature: "Account storage",
        allowance: `${FREE_PLAN.storageMegabytes} MB`,
      },
      {
        feature: "Saved links",
        allowance: `Up to ${formatPlanCount(FREE_PLAN.savedLinks)}`,
      },
      {
        feature: "Largest saved link",
        allowance: `${FREE_PLAN.largestSavedLinkKilobytes} KB`,
      },
      {
        feature: "How long saved links are kept",
        allowance: `${FREE_PLAN.savedLinkRetentionDays} days`,
      },
      {
        feature: "Inactive account deletion",
        allowance: `After ${FREE_PLAN.inactiveAccountDeletionDays} days`,
      },
    ],
  },
  {
    title: "Lynvo Plugin Server usage",
    details: [
      {
        feature: "Monthly requests",
        allowance: `${FREE_PLAN.pluginServerMonthlyRequests}, shared across all Lynvo Plugins`,
      },
      {
        feature: "Daily requests",
        allowance: `${FREE_PLAN.pluginServerDailyRequests}`,
      },
      {
        feature: "Direct Media links",
        allowance: "Included",
        icon: DIRECT_MEDIA_ICON,
      },
      {
        feature: "Bhadoo’s Google Drive Index",
        allowance: "Included",
        icon: {
          url: "/lynvo-plugin-server-assets/icons/sources/bhadoo-cloud.svg",
        },
      },
      {
        feature: "Google Drive Public Folders & Files",
        allowance: "Included",
        icon: {
          url: "/lynvo-plugin-server-assets/icons/sources/google-drive-public-files.webp",
        },
      },
      {
        feature: "Spencerwooo’s OneDrive Vercel Index",
        allowance: "Included",
        icon: {
          url: "/lynvo-plugin-server-assets/icons/sources/onedrive-index.webp",
        },
      },
    ],
  },
  {
    title: "Plugins and Remote Play",
    details: [
      {
        feature: "Custom Plugin Server allowance",
        allowance: "Set by each Plugin Server",
      },
      { feature: "Real-time sync", allowance: "Included" },
      { feature: "Remote Play control", allowance: "Included" },
    ],
  },
] satisfies Array<{ title: string; details: Array<PlanDetail> }>

export function meta(_: Route.MetaArgs) {
  return [
    { title: "Pricing | Lynvo" },
    {
      name: "description",
      content:
        "See the current Lynvo plan, included features, storage, saved-link, and Plugin Server limits.",
    },
  ]
}

export const links: Route.LinksFunction = () => [
  {
    rel: "preload",
    href: interLatinExtendedFontUrl,
    as: "font",
    type: "font/woff2",
    crossOrigin: "anonymous",
  },
]

interface MobilePlanControlsProps {
  className?: string
}

const MobilePlanControls = ({ className }: MobilePlanControlsProps) => {
  const viewTransition = useViewTransition()

  return (
    <div className={cn("flex flex-col gap-3 sm:hidden", className)}>
      <div className="mx-auto grid w-52 max-w-full grid-cols-2 rounded-full bg-muted p-0.5 text-center text-sm">
        <span className="rounded-full bg-background px-3 py-1 shadow-sm">
          Free
        </span>
        <span className="px-3 py-1 text-foreground">More plans</span>
      </div>
      <Link
        prefetch="intent"
        to={authPaths.signIn}
        viewTransition={viewTransition}
        className={cn(
          buttonVariants({ size: "lg" }),
          "mx-auto w-full max-w-2xl"
        )}
      >
        Create a free account
        <HugeiconsIcon
          icon={ArrowUpRight01Icon}
          strokeWidth={2}
          data-icon="inline-end"
        />
      </Link>
    </div>
  )
}

export default function Pricing() {
  const viewTransition = useViewTransition()
  const comparisonTableRef = useRef<HTMLDivElement>(null)
  const comparisonEndRef = useRef<HTMLDivElement>(null)
  const [isComparisonTableVisible, setIsComparisonTableVisible] =
    useState(false)
  const [hasComparisonEndBeenReached, setHasComparisonEndBeenReached] =
    useState(false)

  useEffect(() => {
    const comparisonTable = comparisonTableRef.current
    const comparisonEnd = comparisonEndRef.current

    if (!comparisonTable || !comparisonEnd) {
      return undefined
    }

    const tableObserver = new IntersectionObserver(([entry]) => {
      setIsComparisonTableVisible(entry.isIntersecting)
    })
    const endObserver = new IntersectionObserver(
      ([entry]) => {
        const observerBottom =
          entry.rootBounds?.bottom ??
          window.innerHeight - MOBILE_PRICING_CONTROLS_HEIGHT_PX

        setHasComparisonEndBeenReached(
          entry.boundingClientRect.top <= observerBottom
        )
      },
      {
        rootMargin: `0px 0px -${MOBILE_PRICING_CONTROLS_HEIGHT_PX}px 0px`,
      }
    )

    tableObserver.observe(comparisonTable)
    endObserver.observe(comparisonEnd)

    return () => {
      tableObserver.disconnect()
      endObserver.disconnect()
    }
  }, [])

  const isMobileComparisonControlVisible =
    isComparisonTableVisible && !hasComparisonEndBeenReached

  const mobilePricingSpacerStyle: MobilePricingSpacerStyle = {
    "--mobile-pricing-controls-height": `${MOBILE_PRICING_CONTROLS_HEIGHT_PX}px`,
  }

  return (
    <div className={cn(PAGE_GUTTER_CLASS, "w-full py-16 md:py-24")}>
      <header className="mx-auto flex max-w-3xl flex-col items-center gap-5 text-center">
        <p className="text-sm">Lynvo</p>
        <h1 className="my-4 text-4xl font-normal text-balance md:text-6xl">
          Pricing
        </h1>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
          Lynvo currently offers a Free plan. Review its features and limits.
        </p>
      </header>

      <section
        aria-label="Available plans"
        className="mx-auto mt-14 grid max-w-5xl items-start gap-5 lg:grid-cols-2"
      >
        <Card className={planCardClassName}>
          <CardHeader>
            <CardTitle size="display">Free</CardTitle>
            <CardDescription variant="solid">
              For saving links and opening them in Android players on Android
              TV, Android phones, and Android tablets.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col">
            <div className="flex flex-1 flex-col gap-8">
              <div className="flex items-baseline gap-2">
                <span className="text-6xl font-normal">
                  ₹{FREE_PLAN.priceRupeesPerMonth}
                </span>
                <span className="text-lg text-muted-foreground">/ month</span>
              </div>
              <Link
                prefetch="intent"
                to={authPaths.signIn}
                viewTransition={viewTransition}
                className={cn(buttonVariants({ size: "lg" }), "w-full")}
              >
                Create a free account
                <HugeiconsIcon
                  icon={ArrowUpRight01Icon}
                  strokeWidth={2}
                  data-icon="inline-end"
                />
              </Link>
              <ul className="flex flex-col gap-5">
                {freePlanFeatures.map((feature) => (
                  <li key={feature} className="flex items-start gap-4">
                    <HugeiconsIcon
                      icon={Tick02Icon}
                      strokeWidth={2}
                      className="mt-0.5 size-5 shrink-0"
                    />
                    <span className="text-sm leading-6">{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
          <CardFooter className="sr-only">
            The Free plan is available now.
          </CardFooter>
        </Card>

        <Card variant="ghost" className={planCardClassName}>
          <CardHeader>
            <CardTitle size="display">More plans</CardTitle>
            <CardDescription variant="solid">Coming soon.</CardDescription>
          </CardHeader>
          <CardFooter className="sr-only">
            Additional plans are coming soon.
          </CardFooter>
        </Card>
      </section>

      <section className="mx-auto mt-24 max-w-3xl">
        <header className="flex flex-col gap-3 text-center">
          <h2 className="text-3xl font-normal md:text-4xl">
            Compare features across plans
          </h2>
        </header>

        <div ref={comparisonTableRef} className="mt-12">
          <div className="sticky top-16 z-20 hidden grid-cols-[60%_40%] items-end bg-background py-4 sm:grid">
            <div aria-hidden="true" />
            <div className="flex flex-col items-start gap-3">
              <span className="text-lg">Free</span>
              <Link
                prefetch="intent"
                to={authPaths.signIn}
                viewTransition={viewTransition}
                className={buttonVariants({ size: "sm" })}
              >
                Create a free account
                <HugeiconsIcon
                  icon={ArrowUpRight01Icon}
                  strokeWidth={2}
                  data-icon="inline-end"
                />
              </Link>
            </div>
          </div>
          <Table variant="plain" className="table-fixed">
            <colgroup>
              <col className="w-[58%] sm:w-3/5" />
              <col className="w-[42%] sm:w-2/5" />
            </colgroup>
            <TableHeader className="sr-only">
              <TableRow>
                <TableHead className="w-3/5">Feature</TableHead>
                <TableHead>Free</TableHead>
              </TableRow>
            </TableHeader>
            {planDetailSections.map((section) => (
              <TableBody key={section.title}>
                <TableRow variant="borderless">
                  <TableCell colSpan={2}>
                    <h3 className="pt-12 pb-4 text-2xl font-normal">
                      {section.title}
                    </h3>
                  </TableCell>
                </TableRow>
                {section.details.map(({ feature, allowance, icon }) => (
                  <TableRow key={feature}>
                    <TableCell>
                      <span className="flex min-w-0 items-center gap-2.5 my-5 mr-4 font-medium sm:mr-6">
                        {icon && (
                          <PluginIcon icon={icon} className="size-6 shrink-0" />
                        )}
                        <span className="min-w-0 text-pretty">{feature}</span>
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="block my-5 ml-4 text-muted-foreground sm:ml-6">
                        {allowance}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            ))}
          </Table>

          <div ref={comparisonEndRef} className="h-px sm:hidden" />
          {isMobileComparisonControlVisible && (
            <div
              className="flow-root h-(--mobile-pricing-controls-height) sm:hidden"
              style={mobilePricingSpacerStyle}
            >
              <MobilePlanControls className="fixed inset-x-0 bottom-0 z-40 bg-background px-6 pt-4 pb-4" />
            </div>
          )}
        </div>

        <footer className="mx-auto mt-12 flex max-w-3xl flex-col items-center gap-4 text-center text-sm italic leading-6 text-muted-foreground">
          <p>
            The Free plan includes the storage, saved-link, daily, and monthly
            limits listed on this page. Automated or abusive use may be
            restricted under the{" "}
            <Link
              prefetch="intent"
              to={policyPaths.usagePolicy}
              viewTransition={viewTransition}
              className="text-foreground underline underline-offset-4"
            >
              Usage policy
            </Link>
            .
          </p>
          <p>
            Custom Plugin Server limits are set and enforced by each Plugin
            Server.
          </p>
          <p>
            Plan limits may change as Lynvo develops. Material changes appear in
            the{" "}
            <Link
              prefetch="intent"
              to={sitePaths.changelog}
              viewTransition={viewTransition}
              className="text-foreground underline underline-offset-4"
            >
              changelog
            </Link>
            .
          </p>
        </footer>
      </section>

      <PricingFaq />
    </div>
  )
}
