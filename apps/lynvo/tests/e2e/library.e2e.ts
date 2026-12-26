import { E2E_ORIGIN } from "./environment.ts"
import { expect, readLibraryUrls, saveLink, test } from "./fixtures.ts"

const SHARED_URL = "https://files.example.com/shared-film.mkv"

test("signed-in app pages load without problems", async ({
  page,
  problems,
  signIn,
}) => {
  await signIn("e2e-shell")
  await page.goto("/save")
  await expect(page.locator('input[type="url"], input').first()).toBeEditable()
  await expect(page.locator("[aria-label='Loading saved links…']")).toHaveCount(
    0
  )
  await page.goto("/settings/account")
  await expect(page.getByText("e2e-shell@example.com").first()).toBeVisible()
  expect(problems).toEqual([])
})

test("another site cannot save a link", async ({ page, signIn }) => {
  await signIn("e2e-share")
  await page.route("https://other.example/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<form method="post" action="${E2E_ORIGIN}/api/share"><input name="url" value="${SHARED_URL}"><button>Go</button></form>`,
    })
  )
  await page.goto("https://other.example/")
  await page.getByRole("button").click()
  await page.waitForURL(/\/(?:save|auth\/log-in)/)
  await page.goto(`/save?url=${encodeURIComponent(SHARED_URL)}`)
  await expect(page.getByRole("textbox").first()).toHaveValue(SHARED_URL)
  expect(new URL(page.url()).search).toBe("")
  expect(await readLibraryUrls(page)).toEqual([])
})

test("the library opens again without a network", async ({
  context,
  page,
  signIn,
}) => {
  await signIn("e2e-offline")
  await saveLink(page, "https://files.example.com/offline-film.mkv")
  await page.goto("/save")
  const card = page.getByText(/offline.film/i).first()
  await expect(card).toBeVisible()
  await page.evaluate(async () => {
    const { active } = await navigator.serviceWorker.ready
    if (active?.state !== "activated") {
      await new Promise((resolve) => {
        active?.addEventListener("statechange", resolve, { once: true })
      })
    }
  })
  await context.setOffline(true)
  await page.goto("/save")
  await expect(card).toBeVisible()
})

test("arrow keys move between cards in the TV browser", async ({
  page,
  signIn,
}) => {
  await signIn("e2e-remote-control")
  for (const name of ["first", "second", "third"]) {
    await saveLink(page, `https://files.example.com/${name}-film.mkv`)
  }
  await page.addInitScript(() => {
    Object.defineProperty(window, "TVBro", { value: {} })
  })
  await page.goto("/save")
  await expect(page.locator("html")).toHaveAttribute(
    "data-lynvo-client-profile",
    "tvbro-android-tv"
  )
  const cards = page.locator("[data-nav-key]")
  await expect(cards).toHaveCount(3)
  await cards.nth(0).focus()
  await page.keyboard.press("ArrowRight")
  await expect(cards.nth(1)).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(cards.nth(2)).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(cards.nth(2)).toBeFocused()
  await page.keyboard.press("ArrowLeft")
  await expect(cards.nth(1)).toBeFocused()
})

test("signing out clears this device", async ({ context, page, signIn }) => {
  await signIn("e2e-sign-out")
  await saveLink(page, "https://files.example.com/private-film.mkv")
  await page.goto("/save")
  await expect(page.getByText(/private.film/i).first()).toBeVisible()
  await page.goto("/auth/logout")
  await page.getByRole("button", { name: "Sign out" }).click()
  await page.waitForURL("/")
  const stored = await page.evaluate(() => JSON.stringify(localStorage))
  expect(stored).not.toMatch(/private.film/i)
  expect(stored).not.toContain("e2e-sign-out")
  const cookies = await context.cookies()
  expect(cookies.map(({ name }) => name)).toEqual([])
})

test("a file that is missing once does not break the app", async ({
  context,
  page,
  signIn,
}) => {
  await signIn("e2e-chunk")
  let failures = 0
  await context.route(/\/assets\/app-runtime-.*\.js$/, async (route) => {
    failures += 1
    await (failures === 1
      ? route.fulfill({ status: 404, body: "" })
      : route.continue())
  })
  await page.goto("/save")
  await expect(page.getByText("No saved links yet")).toBeVisible()
  expect(failures).toBeGreaterThan(1)
})
