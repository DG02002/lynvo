import {
  CreditCardIcon,
  CustomerSupportIcon,
  Plug02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { IconSvgElement } from "@hugeicons/react"
import { renderToStaticMarkup } from "react-dom/server"

import { GitHubMark, TelegramMark } from "../components/brand-marks"
import {
  allChangelogPosts,
  findChangelogPost,
} from "../features/site/content/changelog-releases"
import type { ChangelogPost } from "../features/site/content/changelog-releases"
import { docsCatalog } from "../features/site/docs/docs-catalog"
import { getDocumentationImageAsset } from "../features/site/docs/docs-image-assets"
import {
  findDocumentationScreenshot,
  hasDocumentationCode,
} from "../features/site/docs/docs-source"
import {
  FREE_PLAN,
  formatPlanCount,
} from "../features/site/pricing/pricing-content"
import { LYNVO_PLUGINS } from "../lib/lynvo-plugins"
import type { ShareRow, ShareVisual } from "./share-visual"

const SHOWN_CODE_LINES = 6

const drawIcon = (icon: IconSvgElement): string =>
  renderToStaticMarkup(<HugeiconsIcon icon={icon} strokeWidth={1.5} />)

const listRows = (
  icon: IconSvgElement,
  title: string,
  rows: ReadonlyArray<ShareRow>
): ShareVisual => ({
  kind: "rows",
  icon: drawIcon(icon),
  title,
  rows,
})

const listPlugins = (): ShareVisual =>
  listRows(
    Plug02Icon,
    "Lynvo Plugins",
    LYNVO_PLUGINS.map(({ name, icon }) => ({ label: name, image: icon.url }))
  )

const listPlan = (): ShareVisual =>
  listRows(CreditCardIcon, "Free plan", [
    { label: "Price", detail: `₹${FREE_PLAN.priceRupeesPerMonth}` },
    { label: "Storage", detail: `${FREE_PLAN.storageMegabytes} MB` },
    {
      label: "Saved links kept",
      detail: `${FREE_PLAN.savedLinkRetentionDays} days`,
    },
    {
      label: "Requests a month",
      detail: formatPlanCount(FREE_PLAN.pluginServerMonthlyRequests),
    },
    {
      label: "Requests a day",
      detail: formatPlanCount(FREE_PLAN.pluginServerDailyRequests),
    },
  ])

const listSupport = (): ShareVisual =>
  listRows(CustomerSupportIcon, "Contact Lynvo", [
    {
      label: "Telegram",
      icon: renderToStaticMarkup(<TelegramMark />),
      detail: "Private",
    },
    {
      label: "GitHub Issues",
      icon: renderToStaticMarkup(<GitHubMark />),
      detail: "Public",
    },
  ])

const showScreenshot = (name: string): ShareVisual => {
  const asset = getDocumentationImageAsset(name)
  if (!asset) {
    throw new Error(`Documentation screenshot is missing: ${name}`)
  }
  return { kind: "screenshot", source: asset.source }
}

const describeChangelogPost = (
  post: ChangelogPost | undefined
): ShareVisual => {
  if (!post) {
    throw new Error("Changelog post is missing.")
  }
  return post.chart
    ? { kind: "chart" }
    : { kind: "cover", source: post.image.src }
}

const showTitle = (): ShareVisual => ({ kind: "title" })

const pageVisuals: Readonly<Record<string, () => ShareVisual>> = {
  "/": () => ({ kind: "home" }),
  "/pricing": listPlan,
  "/plugins": listPlugins,
  "/help-center": listSupport,
  "/changelog": () => describeChangelogPost(allChangelogPosts[0]),
  "/docs/library-views": () => showScreenshot("library-gallery-view"),
  "/docs/start-guide": showTitle,
}

const describeDocumentation = (path: string): ShareVisual => {
  const section = docsCatalog.sections.find(({ root }) =>
    path.startsWith(`${root}/`)
  )
  if (!section) {
    return showTitle()
  }
  const slug = path.slice(section.root.length + 1)
  const screenshot = findDocumentationScreenshot(section.key, slug)
  if (screenshot) {
    return showScreenshot(screenshot)
  }
  return hasDocumentationCode(section.key, slug, SHOWN_CODE_LINES)
    ? { kind: "code" }
    : showTitle()
}

export const describeShareVisual = (path: string): ShareVisual => {
  const describePage = pageVisuals[path]
  if (describePage) {
    return describePage()
  }
  return path.startsWith("/changelog/")
    ? describeChangelogPost(findChangelogPost(path.slice("/changelog/".length)))
    : describeDocumentation(path)
}
