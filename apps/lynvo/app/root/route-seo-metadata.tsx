import { literal, struct } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { useLocation, useMatches } from "react-router"

export const PRODUCTION_ORIGIN = "https://lynvo.dg02002.workers.dev"

const PUBLIC_EXACT_PATHS = new Set([
  "/",
  "/about",
  "/changelog",
  "/developer",
  "/docs",
  "/help-center",
  "/plugins",
  "/pricing",
  "/policies/cookie-policy",
  "/policies/licenses",
  "/policies/privacy-policy",
  "/policies/terms-of-use",
  "/policies/usage-policy",
])

export const PUBLIC_SITEMAP_PATHS = [...PUBLIC_EXACT_PATHS]

const changelogPostDataSchema = struct({
  changelogPostExists: literal(true),
})

export const hasValidChangelogPostMatch = (
  matches: ReadonlyArray<{ readonly loaderData: unknown }>
) =>
  matches.some((match) => changelogPostDataSchema.decode(match.loaderData).ok)

const normalizePathname = (pathname: string) => {
  if (pathname === "/") {
    return pathname
  }
  return pathname.replace(/\/+$/, "")
}

export const isPublicPath = (pathname: string, changelogPostExists = false) =>
  PUBLIC_EXACT_PATHS.has(pathname) ||
  (pathname.startsWith("/changelog/") && changelogPostExists) ||
  pathname.startsWith("/docs/") ||
  pathname.startsWith("/developer/")

export const getCanonicalUrl = (pathname: string, search: string) => {
  const canonicalUrl = `${PRODUCTION_ORIGIN}${normalizePathname(pathname)}`
  if (!pathname.startsWith("/changelog")) {
    return canonicalUrl
  }
  const type = new URLSearchParams(search).get("type")
  return type === "general" || type === "plugin-server"
    ? `${canonicalUrl}?type=${type}`
    : canonicalUrl
}

export const RouteSeoMetadata = () => {
  const location = useLocation()
  const pathname = normalizePathname(location.pathname)
  const changelogPostExists = hasValidChangelogPostMatch(useMatches())
  const indexable = isPublicPath(pathname, changelogPostExists)
  const canonicalUrl = getCanonicalUrl(pathname, location.search)
  const socialImageUrl = `${PRODUCTION_ORIGIN}/icons/brand/logo-512x512.png`

  return (
    <>
      <link
        rel="sitemap"
        type="application/xml"
        href={`${PRODUCTION_ORIGIN}/sitemap.xml`}
      />
      {indexable ? (
        <>
          <link rel="canonical" href={canonicalUrl} />
          <meta property="og:type" content="website" />
          <meta property="og:site_name" content="Lynvo" />
          <meta property="og:url" content={canonicalUrl} />
          <meta property="og:image" content={socialImageUrl} />
          <meta name="twitter:card" content="summary_large_image" />
          <meta name="twitter:image" content={socialImageUrl} />
        </>
      ) : (
        <meta name="robots" content="noindex, nofollow" />
      )}
    </>
  )
}
