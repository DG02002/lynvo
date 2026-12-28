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
    await expect(image).toHaveAttribute("content", /lynvo-1200x630\.png$/)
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

test("docs, share image, manifest and old addresses are served", async ({
  request,
}) => {
  const [markdown, image, manifest, moved, sitemap] = await Promise.all([
    request.get("/docs/markdown/start-guide"),
    request.get("/images/og/lynvo-1200x630.png"),
    request.get("/site.webmanifest"),
    request.get("/docs/plugin-server/extract", { maxRedirects: 0 }),
    request.get("/sitemap.xml"),
  ])
  expect(markdown.headers()["content-type"]).toBe(
    "text/markdown; charset=utf-8"
  )
  expect(image.headers()["content-type"]).toBe("image/png")
  expect(await manifest.json()).toMatchObject({
    start_url: "/save",
    share_target: { action: "/api/share", method: "POST" },
  })
  expect(moved.status()).toBe(301)
  expect(moved.headers()["location"]).toBe("/developer/extract")
  expect(await sitemap.text()).toContain("/developer/extract")
})
