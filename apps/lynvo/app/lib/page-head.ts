export const PRODUCTION_ORIGIN = "https://lynvo.dg02002.workers.dev"

const OG_IMAGE = {
  url: `${PRODUCTION_ORIGIN}/images/og/lynvo-1200x630.png`,
  width: "1200",
  height: "630",
}

export interface PageHeadInput {
  readonly title: string
  readonly description?: string
  readonly path?: string
  readonly type?: "website" | "article"
}

export const toCanonicalPath = (pathname: string): string =>
  pathname === "/" ? pathname : pathname.replace(/\/+$/, "")

export const pageHead = ({
  title,
  description,
  path,
  type = "website",
}: PageHeadInput) => {
  const summary = description
    ? [{ name: "description", content: description }]
    : []
  if (path === undefined) {
    return {
      meta: [{ title }, ...summary, { name: "robots", content: "noindex" }],
    }
  }
  const url = `${PRODUCTION_ORIGIN}${toCanonicalPath(path)}`
  return {
    meta: [
      { title },
      ...summary,
      { property: "og:type", content: type },
      { property: "og:site_name", content: "Lynvo" },
      { property: "og:title", content: title },
      ...(description
        ? [{ property: "og:description", content: description }]
        : []),
      { property: "og:url", content: url },
      { property: "og:image", content: OG_IMAGE.url },
      { property: "og:image:width", content: OG_IMAGE.width },
      { property: "og:image:height", content: OG_IMAGE.height },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: OG_IMAGE.url },
    ],
    links: [{ rel: "canonical", href: url }],
  }
}
