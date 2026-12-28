import { findChangelogPost } from "../features/site/content/changelog-releases"
import { docsCatalog } from "../features/site/docs/docs-catalog"
import { FREE_PLAN } from "../features/site/pricing/pricing-content"
import { getShareImagePath, PRODUCTION_ORIGIN } from "../lib/page-head"

type ThingValue = string | number | Thing | ReadonlyArray<string | Thing>

interface Thing {
  readonly [property: string]: ThingValue
}

interface DescribedPage {
  readonly path: string
  readonly title: string
  readonly description: string
}

const toUrl = (path: string): string => `${PRODUCTION_ORIGIN}${path}`

const ORGANIZATION_ID = toUrl("/#organization")
const WEBSITE_ID = toUrl("/#website")

const describeHome = (description: string): ReadonlyArray<Thing> => [
  {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    name: "Lynvo",
    url: toUrl("/"),
    inLanguage: "en",
    publisher: { "@id": ORGANIZATION_ID },
  },
  {
    "@type": "Organization",
    "@id": ORGANIZATION_ID,
    name: "Lynvo",
    url: toUrl("/"),
    logo: toUrl("/icons/brand/logo-512x512.png"),
    sameAs: ["https://github.com/DG02002/lynvo"],
  },
  {
    "@type": "WebApplication",
    name: "Lynvo",
    url: toUrl("/"),
    description,
    image: toUrl(getShareImagePath("/")),
    applicationCategory: "MultimediaApplication",
    operatingSystem: "Any",
    browserRequirements: "Requires JavaScript",
    offers: {
      "@type": "Offer",
      price: FREE_PLAN.priceRupeesPerMonth,
      priceCurrency: "INR",
    },
    publisher: { "@id": ORGANIZATION_ID },
  },
]

const describeArticle = (
  { path, title, description }: DescribedPage,
  type: "BlogPosting" | "TechArticle"
): Thing => ({
  "@type": type,
  headline: title,
  description,
  url: toUrl(path),
  mainEntityOfPage: toUrl(path),
  image: toUrl(getShareImagePath(path)),
  inLanguage: "en",
  isPartOf: { "@id": WEBSITE_ID },
  author: { "@type": "Organization", name: "Lynvo", url: toUrl("/") },
  publisher: { "@id": ORGANIZATION_ID },
})

const describeBreadcrumbs = (
  parent: { readonly name: string; readonly path: string },
  page: DescribedPage
): Thing => ({
  "@type": "BreadcrumbList",
  itemListElement: [
    { name: parent.name, path: parent.path },
    { name: page.title, path: page.path },
  ].map(({ name, path }, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name,
    item: toUrl(path),
  })),
})

const describePage = (page: DescribedPage): ReadonlyArray<Thing> => {
  if (page.path === "/") {
    return describeHome(page.description)
  }
  const post = findChangelogPost(page.path.slice("/changelog/".length))
  if (post) {
    return [
      { ...describeArticle(page, "BlogPosting"), datePublished: post.dateTime },
      describeBreadcrumbs({ name: "Changelog", path: "/changelog" }, page),
    ]
  }
  const section = docsCatalog.sections.find(({ root }) =>
    page.path.startsWith(`${root}/`)
  )
  return section
    ? [
        describeArticle(page, "TechArticle"),
        describeBreadcrumbs(
          { name: section.homeTitle, path: section.root },
          page
        ),
      ]
    : []
}

export const createStructuredData = (
  page: DescribedPage
): string | undefined => {
  const graph = describePage(page)
  return graph.length > 0
    ? JSON.stringify({
        "@context": "https://schema.org",
        "@graph": graph,
      }).replaceAll("<", String.raw`\u003c`)
    : undefined
}
