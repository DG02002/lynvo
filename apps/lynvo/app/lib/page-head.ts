export const PRODUCTION_ORIGIN = "https://lynvo.dg02002.workers.dev"

export interface PageHeadInput {
  readonly title: string
  readonly site?: string
  readonly description?: string
  readonly path?: string
  readonly publishedOn?: string
  readonly type?: "website" | "article"
}

const toCanonicalPath = (pathname: string): string =>
  pathname === "/" ? pathname : pathname.replace(/\/+$/, "")

export const getShareImagePath = (path: string): string =>
  `/images/og${path === "/" ? "/home" : path}.jpg`

export const pageHead = ({
  title,
  site,
  description,
  path,
  publishedOn,
  type = "website",
}: PageHeadInput) => {
  const canonicalPath = path === undefined ? undefined : toCanonicalPath(path)
  const url = `${PRODUCTION_ORIGIN}${canonicalPath ?? ""}`
  const share = {
    "og:type": type,
    "og:site_name": "Lynvo",
    "og:title": title,
    "og:description": description,
    "og:url": canonicalPath && url,
    "og:image": `${PRODUCTION_ORIGIN}${getShareImagePath(canonicalPath ?? "/")}`,
    "og:image:type": "image/jpeg",
    "og:image:width": "1200",
    "og:image:height": "630",
    "og:image:alt": title,
    "article:published_time": publishedOn,
  }
  return {
    meta: [
      { title: site ? `${title} | ${site}` : title },
      ...(description ? [{ name: "description", content: description }] : []),
      ...(canonicalPath ? [] : [{ name: "robots", content: "noindex" }]),
      ...Object.entries(share).flatMap(([property, content]) =>
        content ? [{ property, content }] : []
      ),
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: canonicalPath ? [{ rel: "canonical", href: url }] : [],
  }
}
