import sharp from "sharp"

import { PRODUCTION_ORIGIN } from "../../app/lib/page-head.ts"
import { expect, test } from "./fixtures.ts"

const SHELLS = [
  { path: "/save", title: /Library|Lynvo/ },
  { path: "/save/a/b", title: /Library|Lynvo/ },
  { path: "/settings/security/sessions", title: /Settings|Lynvo/ },
  { path: "/auth/log-in", title: /Sign in|Lynvo/ },
]
const PUBLIC_PAGES = [
  "/",
  "/about",
  "/changelog",
  "/developer",
  "/docs/start-guide",
  "/help-center",
  "/plugins",
  "/policies/privacy-policy",
  "/pricing",
]
const HERO_IMAGE = /\/images\/homepage\/home-hero-app/
const HERO_VARIANTS = [
  { name: "light", colorScheme: "light", stored: "", isDark: false },
  { name: "dark", colorScheme: "dark", stored: "", isDark: true },
  { name: "chosen dark", colorScheme: "light", stored: "dark", isDark: true },
  { name: "chosen light", colorScheme: "dark", stored: "light", isDark: false },
] as const

for (const { path } of SHELLS) {
  test(`${path} answers with its own shell`, async ({ request }) => {
    const response = await request.get(path)
    const html = await response.text()
    expect(response.status()).toBe(200)
    expect(response.headers()["x-robots-tag"]).toBe("noindex")
    expect(html).not.toContain('data-prerendered="page"')
  })
}

for (const path of ["/nope", "/assets/missing.js"]) {
  test(`${path} answers 404`, async ({ request }) => {
    const response = await request.get(path)
    expect(response.status()).toBe(404)
  })
}

for (const path of PUBLIC_PAGES) {
  test(`${path} hydrates without problems and describes itself`, async ({
    page,
    problems,
  }) => {
    const response = await page.goto(path, { waitUntil: "networkidle" })
    expect(response?.status()).toBe(200)
    await expect(page.locator("h1").first()).toBeVisible()
    const image = page.locator('meta[property="og:image"]')
    await expect(image).toHaveAttribute("content", /\/images\/og\/.+\.jpg$/)
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1)
    await expect(page.locator('meta[name="description"]')).toHaveCount(1)
    expect(problems).toEqual([])
  })
}

test("page styles win over the base styles after a direct visit", async ({
  page,
}) => {
  await page.goto("/developer/authentication")
  const paragraph = page.locator(".typeset p").nth(1)
  await expect(paragraph).not.toHaveCSS("margin-top", "0px")
})

for (const { name, colorScheme, stored, isDark } of HERO_VARIANTS) {
  test(`home downloads one hero image: ${name}`, async ({ page }) => {
    const downloads = new Set<string>()
    page.on("request", (request) => {
      if (HERO_IMAGE.test(request.url())) {
        downloads.add(request.url())
      }
    })
    await page.emulateMedia({ colorScheme })
    await page.addInitScript((theme) => {
      if (theme) {
        localStorage.setItem("lynvo-theme", theme)
      }
    }, stored)
    await page.goto("/", { waitUntil: "networkidle" })
    expect([...downloads]).toHaveLength(1)
    expect([...downloads][0]).toContain(".avif")
    expect([...downloads][0]?.includes("-dark")).toBe(isDark)
  })
}

test("the home changelog line reaches the page edge and posts open at the top", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 900 })
  await page.goto("/", { waitUntil: "networkidle" })
  const row = page.locator(".home-changelog-row")
  const line = await row.locator("ol").boundingBox()
  expect((line?.x ?? 0) + (line?.width ?? 0)).toBe(1920)

  const post = row.getByRole("link").first()
  const title = await post.locator("span").first().innerText()
  await post.click()
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
})

test("a closing screenshot leaves the page while it scrolls", async ({
  page,
}) => {
  await page.goto("/docs/library-views", { waitUntil: "networkidle" })
  await page
    .getByRole("button", { name: /^Open image/ })
    .first()
    .click()
  const viewer = page.locator(".docs-screenshot-zoom__stage")
  await expect(viewer).toBeVisible()
  await page.keyboard.press("Escape")
  await page.evaluate(() => {
    const scroll = () => {
      window.scrollBy(0, 2)
      requestAnimationFrame(scroll)
    }
    scroll()
  })
  await expect(viewer).toHaveCount(0, { timeout: 1500 })
})

test("switching documentation pages shows no loading state", async ({
  page,
}) => {
  await page.goto("/docs/start-guide", { waitUntil: "networkidle" })
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector("[aria-label='Loading documentation']")) {
        document.documentElement.dataset.sawLoading = "true"
      }
    }).observe(document.body, { childList: true, subtree: true })
  })
  const link = page.locator('main a[href^="/docs/"]:visible').last()
  const heading = page.getByRole("heading", { level: 1 })
  const title = await heading.innerText()
  await link.click()
  await expect(heading).not.toHaveText(title)
  await expect(page.locator("html")).not.toHaveAttribute("data-saw-loading")
})

test("docs pages switch without an animation", async ({ page }) => {
  await page.goto("/docs/start-guide", { waitUntil: "networkidle" })
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document)
    document.startViewTransition = (update) => {
      document.documentElement.dataset.animated = "true"
      return start(update)
    }
  })
  await page.locator('main a[href^="/docs/"]:visible').last().click()
  await expect(page).not.toHaveURL(/start-guide/)
  await expect(page.locator("html")).not.toHaveAttribute("data-animated")
  await page.locator('a[href="/"]:visible').first().click()
  await expect(page.locator("html")).toHaveAttribute("data-animated", "true")
})

test("docs, manifest and old addresses are served", async ({ request }) => {
  const [markdown, manifest, moved] = await Promise.all([
    request.get("/docs/markdown/start-guide"),
    request.get("/site.webmanifest"),
    request.get("/docs/plugin-server/extract", { maxRedirects: 0 }),
  ])
  expect(markdown.headers()["content-type"]).toBe(
    "text/markdown; charset=utf-8"
  )
  expect(markdown.headers()["link"]).toBe(
    `<${PRODUCTION_ORIGIN}/docs/start-guide>; rel="canonical"`
  )
  const app = await manifest.json()
  expect(app).toMatchObject({
    start_url: "/save",
    share_target: {
      action: "/api/share",
      method: "POST",
      enctype: "application/x-www-form-urlencoded",
      params: { title: "title", text: "text", url: "url" },
    },
  })
  expect(moved.status()).toBe(301)
  expect(moved.headers()["location"]).toBe("/developer/extract")
})

interface AppIcon {
  readonly src: string
  readonly sizes: string
}

interface AppManifest {
  readonly screenshots: ReadonlyArray<
    AppIcon & { form_factor: string; type: string }
  >
  readonly icons: ReadonlyArray<AppIcon>
  readonly shortcuts: ReadonlyArray<{ readonly icons: ReadonlyArray<AppIcon> }>
}

test("every app icon has the size it promises", async ({ request }) => {
  const manifest: AppManifest = await (
    await request.get("/site.webmanifest")
  ).json()
  const ratios = new Map<string, number>()
  expect(manifest.screenshots.length).toBeGreaterThan(0)
  for (const screenshot of manifest.screenshots) {
    const { width, height, format } = await sharp(
      await (await request.get(screenshot.src)).body()
    ).metadata()
    expect(["jpeg", "png"]).toContain(format)
    expect(screenshot.type).toBe("image/" + format)
    expect(width + "x" + height).toBe(screenshot.sizes)
    const ratio = width / height
    expect(Math.max(ratio, 1 / ratio)).toBeLessThanOrEqual(2.3)
    expect(ratios.get(screenshot.form_factor) ?? ratio).toBe(ratio)
    ratios.set(screenshot.form_factor, ratio)
  }
  const icons = [
    ...manifest.icons,
    ...manifest.shortcuts.flatMap((shortcut) => shortcut.icons),
    { src: "/icons/brand/logo-180x180.png", sizes: "180x180" },
  ]
  for (const { src, sizes } of icons) {
    const { width, height } = await sharp(
      await (await request.get(src)).body()
    ).metadata()
    expect(`${src} ${width}x${height}`).toBe(`${src} ${sizes}`)
  }
  const appleIcon = await request.get("/icons/brand/logo-180x180.png")
  expect((await sharp(await appleIcon.body()).stats()).isOpaque).toBe(true)
})

const readTag = (html: string, name: string): string =>
  new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`).exec(
    html
  )?.[1] ?? ""

test("every public page describes itself to search and link previews", async ({
  request,
}) => {
  const sitemap = await (await request.get("/sitemap.xml")).text()
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    ([, url = ""]) => url
  )
  expect(urls.length).toBeGreaterThan(40)
  const pages = await Promise.all(
    urls.map(async (url) => {
      const path = url.replace(PRODUCTION_ORIGIN, "") || "/"
      const html = await (await request.get(path)).text()
      const imageUrl = readTag(html, "og:image")
      const image = await request.get(imageUrl.replace(PRODUCTION_ORIGIN, ""))
      const { width, height, format } = await sharp(
        await image.body()
      ).metadata()
      const structured = /<script type="application\/ld\+json">(.*?)<\/script>/
        .exec(html)
        ?.at(1)
      return {
        url,
        title: /<title>([^<]+)<\/title>/.exec(html)?.[1] ?? "",
        description: readTag(html, "description"),
        canonical: /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1],
        shared: readTag(html, "og:url"),
        headings: html.match(/<h1\b/g)?.length,
        imageUrl,
        picture: `${format} ${width}x${height}`,
        structured: structured ? JSON.parse(structured) : undefined,
      }
    })
  )
  for (const page of pages) {
    expect(page).toMatchObject({
      canonical: page.url,
      shared: page.url,
      headings: 1,
      picture: "jpeg 1200x630",
    })
    expect(page.description.length, page.url).toBeGreaterThanOrEqual(50)
    expect(page.description.length, page.url).toBeLessThanOrEqual(200)
    if (/\/(?:docs|developer|changelog)\/./.test(page.url)) {
      expect(page.structured["@graph"]).toHaveLength(2)
    }
  }
  for (const key of ["title", "description", "imageUrl"] as const) {
    expect(new Set(pages.map((page) => page[key])).size, key).toBe(pages.length)
  }
})

test("an old changelog link opens the post it was shared for", async ({
  page,
}) => {
  await page.goto("/changelog/2026-12-28?type=plugin-server")
  await expect(page).toHaveURL(/\/changelog\/2026-12-28-plugin-server$/)
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Clear reasons for failed links"
  )
})
