import { render, waitFor } from "@testing-library/react"
import { createMemoryRouter, RouterProvider } from "react-router"

import {
  getCanonicalUrl,
  hasValidChangelogPostMatch,
  isPublicPath,
  PRODUCTION_ORIGIN,
  RouteSeoMetadata,
} from "../app/root/route-seo-metadata"

const renderPath = (path: string) => {
  const router = createMemoryRouter(
    [{ path: "*", element: <RouteSeoMetadata /> }],
    { initialEntries: [path] }
  )
  return render(<RouterProvider router={router} />)
}

describe("route SEO metadata", () => {
  it("renders the production canonical and social metadata for public routes", async () => {
    renderPath("/about")
    await waitFor(() => {
      expect(
        document.head.querySelector('link[rel="canonical"]')
      ).toHaveAttribute("href", `${PRODUCTION_ORIGIN}/about`)
    })
    expect(
      document.head.querySelector('meta[property="og:url"]')
    ).toHaveAttribute("content", `${PRODUCTION_ORIGIN}/about`)
    expect(
      document.head.querySelector('meta[name="twitter:card"]')
    ).toHaveAttribute("content", "summary_large_image")
    expect(document.head.querySelector('link[rel="sitemap"]')).toHaveAttribute(
      "href",
      `${PRODUCTION_ORIGIN}/sitemap.xml`
    )
  })

  it("marks private routes noindex without a canonical URL", async () => {
    renderPath("/settings/security")
    await waitFor(() => {
      expect(
        document.head.querySelector('meta[name="robots"]')
      ).toHaveAttribute("content", "noindex, nofollow")
    })
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull()
  })

  it("uses route data to index only valid changelog posts", () => {
    const validPostMatches = [
      { loaderData: { changelogPostExists: true } },
    ] satisfies Array<{ loaderData: unknown }>
    const invalidPostMatches = [
      { loaderData: { changelogPostExists: false } },
    ] satisfies Array<{ loaderData: unknown }>

    expect(hasValidChangelogPostMatch(validPostMatches)).toBe(true)
    expect(hasValidChangelogPostMatch(invalidPostMatches)).toBe(false)
    expect(isPublicPath("/changelog/known-post", true)).toBe(true)
    expect(isPublicPath("/changelog/unknown-post", false)).toBe(false)
  })

  it("preserves the selected changelog category in its canonical URL", () => {
    expect(
      getCanonicalUrl("/changelog/known-post", "?type=plugin-server")
    ).toBe(`${PRODUCTION_ORIGIN}/changelog/known-post?type=plugin-server`)
  })
})
