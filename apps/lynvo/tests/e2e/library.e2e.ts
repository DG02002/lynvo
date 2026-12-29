import type { Locator, Page } from "playwright/test"

import { E2E_ORIGIN } from "./environment.ts"
import { expect, readLibraryUrls, saveLink, test } from "./fixtures.ts"

const checkHeaderMenuNavigation = async (page: Page) => {
  const first = page.locator("[data-nav-region=list] [data-nav-key]").first()
  const trigger = page.locator("[data-immersive-header] [aria-haspopup=menu]")
  await first.focus()
  await page.keyboard.press("ArrowUp")
  await expect(trigger).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(first).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("menu")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(trigger).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(first).toBeFocused()
  await expect(page.getByRole("menu")).toHaveCount(0)
  await checkRowMenuNavigation(page)
}

const checkRowMenuNavigation = async (page: Page) => {
  const rows = page.locator("[data-nav-region=list] [data-nav-key]")
  const first = rows.first()
  const rowMenu = page
    .locator("[data-nav-region=list] [data-row-state] [aria-haspopup=menu]")
    .first()
  await page.keyboard.press("ArrowRight")
  await expect(rowMenu).toBeFocused()
  await expect(rowMenu).toHaveAttribute("aria-expanded", "false")
  await page.keyboard.press("ArrowLeft")
  await expect(first).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("menu")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(rowMenu).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(rows.nth(1)).toBeFocused()
  await expect(page.getByRole("menu")).toHaveCount(0)
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowUp")
  await expect(first).toBeFocused()
}

test("list menus return vertical focus to items and stay closed at the edges", async ({
  page,
  signIn,
}) => {
  await signIn("e2e-list-navigation")
  await saveLink(page, "https://files.example.com/first.mkv")
  await saveLink(page, "https://files.example.com/second.mkv")
  await page.addInitScript(() =>
    localStorage.setItem("lynvo:settings:media-view", "list")
  )
  await page.goto("/save")
  const rows = page.locator("[data-nav-region=list] [data-nav-key]")
  await expect(rows).toHaveCount(2)
  await rows.first().focus()
  await checkRowMenuNavigation(page)
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowUp")
  const menus = page.locator("[data-row-state] [aria-haspopup=menu]")
  await expect(menus.first()).toBeFocused()
  await expect(menus.first()).toHaveAttribute("aria-expanded", "false")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("menu")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(menus.last()).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(menus.last()).toBeFocused()
  await expect(menus.last()).toHaveAttribute("aria-expanded", "false")
})

for (const [view, user] of [
  ["list", "e2e-list-layout"],
  ["gallery", "e2e-gallery-layout"],
] as const) {
  test(`the ${view} reserves the live item bounds before data arrives`, async ({
    page,
    signIn,
  }) => {
    await signIn(user)
    await saveLink(page, "https://files.example.com/first-film.mkv")
    await saveLink(page, "https://files.example.com/second-film.mkv")
    await page.addInitScript(
      (mode) => localStorage.setItem("lynvo:settings:media-view", mode),
      view
    )
    const data = Promise.withResolvers<undefined>()
    await page.route("**/api/data/links", async (route) => {
      await data.promise
      await route.continue()
    })
    const bounds = async (rows: Locator, width: number) => {
      await page.setViewportSize({ width, height: 900 })
      await expect(rows.first()).toBeVisible()
      return rows.evaluateAll((elements) =>
        elements.slice(0, 2).map((element) => {
          const {
            x,
            y,
            width: rowWidth,
            height,
          } = element.getBoundingClientRect()
          return [x, y, rowWidth, height]
        })
      )
    }
    await page.goto("/save", { waitUntil: "domcontentloaded" })
    const placeholders = page.locator(
      "[data-library] [role=status] [aria-hidden=true] > div"
    )
    const desktop = await bounds(placeholders, 1440)
    const mobile = await bounds(placeholders, 390)
    data.resolve(undefined)
    const live = page.locator(
      view === "list" ? "[data-row-state]" : "[data-testid=gallery-save-item]"
    )
    await expect(live).toHaveCount(2)
    const firstMobile = await bounds(live, 390)
    const firstDesktop = await bounds(live, 1440)
    expect(firstMobile[0]).toEqual(mobile[0])
    expect(firstDesktop[0]).toEqual(desktop[0])
    expect(firstMobile[1]?.[1]).toBe(mobile[1]?.[1])
    expect(firstDesktop[1]?.[1]).toBe(desktop[1]?.[1])
  })
}

test("season loading reserves the episode row and still across breakpoints", async ({
  page,
  signIn,
}) => {
  await signIn("e2e-season-layout")
  for (const episode of ["S01E01", "S01E02"]) {
    await saveLink(
      page,
      `https://files.example.com/Night.Harbor.${episode}.mkv`
    )
  }
  const data = Promise.withResolvers<undefined>()
  await page.route("**/api/data/links", async (route) => {
    await data.promise
    await route.continue()
  })
  await page.goto("/save?group=tv%3Anight%20harbor%3AS01", {
    waitUntil: "domcontentloaded",
  })
  const measure = async (row: Locator) => {
    await expect(row).toBeVisible()
    const sizes = []
    for (const width of [1440, 900, 390]) {
      await page.setViewportSize({ width, height: 900 })
      const rect = await row.boundingBox()
      const still = await row.locator(".aspect-video").first().boundingBox()
      if (!rect || !still) {
        throw new Error("Expected a visible episode row and still")
      }
      sizes.push([
        rect.x,
        rect.width,
        rect.height,
        still.x,
        still.width,
        still.height,
        still.y - rect.y,
      ])
    }
    return sizes
  }
  const content = page.locator("[data-immersive-content]")
  const loading = await measure(
    content.locator("[role=status] [aria-hidden=true] > div").first()
  )
  data.resolve(undefined)
  expect(await measure(content.locator("[data-row-state]").first())).toEqual(
    loading
  )
})

const checkBrowserGestures = async (page: Page) => {
  const content = page.locator("[data-immersive-content]").last()
  await expect(content).toHaveCSS("overscroll-behavior-x", "auto")
  await expect(content).toHaveCSS("overscroll-behavior-y", "none")
  await expect(page.locator("html")).toHaveCSS("overscroll-behavior-y", "none")
  const opened = page.url()
  await page.goBack()
  await expect(page).toHaveURL(new URL("/save", E2E_ORIGIN).href)
  await expect(content).toHaveCount(0)
  await expect(page.locator("html")).toHaveCSS("overscroll-behavior-y", "auto")
  await page.goForward()
  await expect(page).toHaveURL(opened)
  await expect(content).toBeVisible()
}

const SHARED_URL = "https://files.example.com/shared-film.mkv"
const SHOW_FOLDER = {
  title: "Night Harbor S01",
  files: [1, 2, 3].map((episode) => ({
    label: `Night.Harbor.S01E0${episode}.1080p.mkv`,
    url: `https://files.example.com/night-harbor-${episode}.mkv`,
    type: "file",
    mediaNodeKind: "playable",
  })),
}
const PIXEL = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"/>`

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

test("a saved library shows no loading state on a refresh or when it opens", async ({
  page,
  signIn,
}) => {
  await signIn("e2e-refresh")
  for (const episode of ["S01E01", "S01E02"]) {
    await saveLink(
      page,
      `https://files.example.com/Night.Harbor.${episode}.mkv`
    )
  }
  await page.goto("/save")
  const group = page.getByRole("button", { name: /Open Night Harbor/ })
  await expect(group).toBeVisible()
  await page.addInitScript(() => {
    const look = () => {
      for (const status of document.querySelectorAll("[role=status]")) {
        const label = status.getAttribute("aria-label") ?? ""
        if (
          /^Loading (?:saved links|folder|gallery group)/.test(label) &&
          status.checkVisibility({ visibilityProperty: true })
        ) {
          document.documentElement.dataset.seenLoadingState = label
        }
      }
      requestAnimationFrame(look)
    }
    look()
  })
  const root = page.locator("html")

  await page.reload()
  await expect(group).toBeVisible()
  await group.click({ position: { x: 20, y: 20 } })
  const episodes = page.locator("[data-nav-key]")
  await expect(episodes).toHaveCount(2)
  await expect(root).not.toHaveAttribute("data-seen-loading-state")
  await expect(page.getByText(/watched/i)).toHaveCount(0)

  await page.reload()
  await expect(episodes).toHaveCount(2)
  await expect(root).not.toHaveAttribute("data-seen-loading-state")
})

test("pointing at a show folder loads its episode images before it opens", async ({
  page,
  signIn,
}) => {
  await signIn("e2e-episodes")
  await saveLink(page, "https://files.example.com/night-harbor", SHOW_FOLDER)
  const asked: Array<{ episodeNumber?: number; knownShowId?: number }> = []
  await page.route("**/api/data/media-artwork", async (route) => {
    const { requests } = route.request().postDataJSON() as {
      requests: typeof asked
    }
    asked.push(...requests)
    await route.fulfill({
      json: {
        results: requests.map(({ episodeNumber }) => ({
          posterPath: "/poster.jpg",
          stillPath: episodeNumber && `/still-${episodeNumber}.jpg`,
          episodeTitle: episodeNumber && `Tide ${episodeNumber}`,
          identity: { providerId: 7, title: "Night Harbor" },
        })),
      },
    })
  })
  await page.route("https://image.tmdb.org/**", (route) =>
    route.fulfill({ contentType: "image/svg+xml", body: PIXEL })
  )
  const pointed = Promise.withResolvers<undefined>()
  await page.route("**/api/data/links/files?*", async (route) => {
    await pointed.promise
    await route.continue()
  })
  await page.goto("/save")
  const card = page.getByRole("button", { name: /View Night Harbor/ })
  await expect(page.locator('img[src*="/poster.jpg"]').first()).toBeVisible()
  expect(asked.some(({ episodeNumber }) => episodeNumber)).toBe(false)
  await card.hover({ position: { x: 20, y: 20 } })
  pointed.resolve(undefined)
  await expect.poll(() => asked.length).toBe(4)
  expect(
    asked
      .slice(1)
      .map(({ episodeNumber, knownShowId }) => [episodeNumber, knownShowId])
  ).toEqual([
    [1, 7],
    [2, 7],
    [3, 7],
  ])
  await card.click({ position: { x: 20, y: 20 } })
  await expect(page.locator('img[src*="/still-"]')).toHaveCount(3)
  await expect(page.getByText("2. Tide 2").first()).toBeVisible()
  expect(asked).toHaveLength(4)
  await checkHeaderMenuNavigation(page)
  await checkBrowserGestures(page)
})

const createQualityFolder = (season: number, label: string, size: string) => ({
  label,
  id: `s${season}-${label}`,
  type: "folder",
  mediaNodeKind: "group",
  children: [
    {
      label: `Night.Harbor.S0${season}E01.${label.replaceAll(" ", ".")}.mkv`,
      url: `https://files.example.com/s${season}/${encodeURIComponent(label)}.mkv`,
      type: "file",
      mediaNodeKind: "playable",
      size,
    },
  ],
})

test("folders open as tabs with the best quality first", async ({
  page,
  signIn,
}) => {
  await signIn("e2e-folder-tabs")
  await saveLink(page, "https://files.example.com/night-harbor", {
    title: "Night Harbor",
    files: [
      {
        label: "Season 2",
        id: "s2",
        type: "folder",
        mediaNodeKind: "group",
        children: [createQualityFolder(2, "HEVC NF 1080p", "2 GB")],
      },
      {
        label: "Season 1",
        id: "s1",
        type: "folder",
        mediaNodeKind: "group",
        children: [
          createQualityFolder(1, "HEVC NF 1080p", "2 GB"),
          createQualityFolder(1, "AVC NF 1080p", "4 GB"),
          createQualityFolder(1, "HEVC NF 2160p DV HDR", "8 GB"),
        ],
      },
    ],
  })
  await page.goto("/save")
  await page
    .getByRole("button", { name: /View Night Harbor/ })
    .click({ position: { x: 20, y: 20 } })
  const toggleTabs = async () => {
    await page
      .getByRole("button", { name: "Open menu for Night Harbor", exact: true })
      .click()
    await page.getByText("Show folders as tabs").click()
    await page.keyboard.press("Escape")
  }
  const tabs = page.locator("[data-folder-tabs] button:visible")
  const openTabs = page.locator(
    "[data-folder-tabs] [aria-current=page]:visible"
  )
  await expect(tabs).toHaveText([
    "Season 1",
    "Season 2",
    "2160p NF DV-HDR",
    "1080p NF AVC",
    "1080p NF HEVC",
  ])
  await expect(openTabs).toHaveText(["Season 1", "2160p NF DV-HDR"])
  await tabs.filter({ hasText: "1080p NF AVC" }).click()
  await expect(openTabs).toHaveText(["Season 1", "1080p NF AVC"])
  await expect(page.locator("[data-media-list-row]")).toHaveCount(1)
  const headerMenu = page.locator(
    "[data-immersive-header] [aria-haspopup=menu]"
  )
  await headerMenu.focus()
  await page.keyboard.press("ArrowDown")
  await expect(openTabs.nth(1)).toBeFocused()
  await expect(headerMenu).toHaveAttribute("aria-expanded", "false")
  await page.keyboard.press("ArrowDown")
  await expect(
    page.locator("[data-media-list-row] [data-nav-key]").first()
  ).toBeFocused()
  await page.reload()
  await expect(openTabs).toHaveText(["Season 1", "1080p NF AVC"])
  await tabs.filter({ hasText: "Season 2" }).click()
  await expect(openTabs).toHaveText(["Season 2", "1080p NF HEVC"])
  const desktopSize = page.viewportSize()
  await page.setViewportSize({ width: 390, height: 800 })
  await expect(tabs).toHaveCount(0)
  await page.getByRole("button", { name: "Folder: Season 2" }).click()
  await page.getByRole("menuitemradio", { name: "Season 1" }).click()
  await page.getByRole("button", { name: "Folder: 2160p NF DV-HDR" }).click()
  await expect(page.getByRole("menuitemradio")).toHaveText([
    "2160p NF DV-HDR",
    "1080p NF AVC",
    "1080p NF HEVC",
  ])
  await page.getByRole("menuitemradio", { name: "1080p NF AVC" }).click()
  await expect(
    page.getByRole("button", { name: "Folder: 1080p NF AVC" })
  ).toBeVisible()
  await page.setViewportSize(desktopSize ?? { width: 1280, height: 720 })
  await expect(openTabs).toHaveText(["Season 1", "1080p NF AVC"])
  await toggleTabs()
  await expect(tabs).toHaveCount(0)
  await expect(page.getByRole("button", { name: /^Season 2/ })).toBeVisible()
  await page.getByRole("button", { name: "Open menu for Season 2" }).click()
  await expect(page.getByRole("menuitem")).toHaveText([
    "Select",
    "Remove folder",
  ])
  await expect(page.getByRole("separator")).toHaveCount(0)
  await page.keyboard.press("Escape")
  await toggleTabs()
  await expect(openTabs).toHaveCount(2)
  await page.goBack()
  await expect(page).toHaveURL(/\/save$/)
})

test("changing pages quickly raises no errors", async ({
  page,
  problems,
  signIn,
}) => {
  await signIn("e2e-quick")
  await page.goto("/settings/general")
  const tabs = page.getByRole("navigation", { name: "Settings sections" })
  await expect(
    page.getByRole("button", { name: /@example\.com/ })
  ).toBeVisible()
  await tabs.evaluate(async (navigation) => {
    const links = [...navigation.querySelectorAll("a")]
    for (const [index, link] of [...links, ...links, ...links].entries()) {
      link.click()
      await new Promise((resolve) => {
        setTimeout(resolve, index)
      })
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 300)
    })
  })
  expect(problems).toEqual([])
})

test("arrow keys move between cards in the TV browser", async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 960, height: 540 })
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
  await expect(
    page.locator("[data-nav-grid] [aria-haspopup=menu]:visible")
  ).toHaveCount(0)
  await cards.nth(0).focus()
  await page.keyboard.press("Tab")
  await expect(cards.nth(1)).toBeFocused()
  await page.keyboard.press("Shift+Tab")
  await expect(cards.nth(0)).toBeFocused()
  const actions = page.getByRole("navigation", { name: "Library actions" })
  await expect(actions).toBeInViewport()
  await expect(page.locator("#save-section-recent")).toBeHidden()
  await expect(page.locator("[data-library-shell]")).toHaveCSS(
    "padding-top",
    "8px"
  )
  await page.keyboard.press("ArrowUp")
  await expect(
    actions.getByRole("button", { name: "Remote Play" })
  ).toBeFocused()
  await page.keyboard.press("Enter")
  const remote = page.getByRole("dialog", { name: "Connect Remote Play" })
  const search = remote.getByRole("button", { name: "Search again" })
  const close = remote.getByRole("button", { name: "Cancel" })
  await expect(search).toBeVisible()
  await search.focus()
  await page.keyboard.press("ArrowDown")
  await expect(close).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await expect(search).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(
    actions.getByRole("button", { name: "Remote Play" })
  ).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(actions.getByRole("link", { name: "Settings" })).toBeFocused()
  await page.keyboard.press("ArrowRight")
  const signOut = actions.getByRole("button", { name: "Sign out" })
  await expect(signOut).toBeFocused()
  await expect(signOut).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)")
  await expect(signOut).toHaveCSS("outline-style", "solid")
  await page.keyboard.press("Enter")
  const dialog = page.getByRole("alertdialog")
  const cancel = dialog.getByRole("button", { name: "Cancel" })
  await expect(cancel).toBeFocused()
  await expect(cancel).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)")
  await page.keyboard.press("ArrowUp")
  await expect(dialog.getByRole("button", { name: "Sign out" })).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(cancel).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(dialog).toBeHidden()
  await expect(signOut).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(cards.nth(0)).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(cards.nth(1)).toBeFocused()
  await expect(cards.nth(1)).toHaveCSS("outline-style", "solid")
  await expect(cards.nth(1)).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
  await page.keyboard.press("ArrowRight")
  await expect(cards.nth(2)).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(cards.nth(2)).toBeFocused()
  await page.keyboard.press("ArrowLeft")
  await expect(cards.nth(1)).toBeFocused()
  await page.reload()
  await expect(
    page.locator("[data-nav-chunk] [data-nav-key]").nth(1)
  ).toBeFocused()
  await expect(page.locator("html")).toHaveAttribute(
    "data-lynvo-reduced-effects",
    "true"
  )
  const motion = await page.evaluate(() => {
    const spinner = document.createElement("span")
    spinner.className = "animate-spin"
    document.body.insertAdjacentElement("beforeend", spinner)
    const count = getComputedStyle(spinner).animationIterationCount
    spinner.className = "animate-pulse"
    const animation = getComputedStyle(spinner)
    const result = {
      count,
      iterations: animation.animationIterationCount,
      duration: animation.animationDuration,
    }
    spinner.remove()
    return result
  })
  expect(motion.count).toBe("infinite")
  expect(motion.iterations).toBe("1")
  expect(
    Number.parseFloat(motion.duration) *
      (motion.duration.endsWith("ms") ? 1 : 1000)
  ).toBeLessThanOrEqual(0.01)
})

test("a link added inside an open show joins it without leaving the page", async ({
  page,
  signIn,
}) => {
  await signIn("e2e-add-link")
  await saveLink(page, "https://files.example.com/Tide.Watch.2019.S01E01.mkv")
  await saveLink(page, "https://files.example.com/Tide.Watch.2019.S01E02.mkv")
  await page.goto("/save")
  await page
    .getByRole("button", { name: /Open Tide Watch/ })
    .click({ position: { x: 20, y: 20 } })
  await expect(page).toHaveURL(/group=/)
  const openShow = page.url()

  await page
    .locator("header")
    .getByRole("button", { name: /Open menu/ })
    .click()
  await page.getByRole("menuitem", { name: "Add link" }).click()
  const dialog = page.getByRole("dialog", { name: "Add link" })
  const input = dialog.getByRole("textbox", { name: "Link" })
  await expect(input).toBeFocused()
  await input.fill("https://files.example.com/Tide.Watch.S01E03.mkv")
  await input.press("Enter")
  await expect(dialog.getByRole("status", { name: "Added link" })).toBeVisible()
  await expect(page).toHaveURL(openShow)

  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(openShow)
  await expect(page.locator("[data-nav-key]")).toHaveCount(3)
  await checkHeaderMenuNavigation(page)
  await checkBrowserGestures(page)
})

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true, viewport: { width: 393, height: 852 } })

  test("holding a row on a small screen opens its menu and keeps it open", async ({
    page,
    signIn,
  }) => {
    await signIn("e2e-touch-hold")
    await saveLink(page, "https://files.example.com/held.mkv", {
      title: "Held folder",
      files: [],
    })
    await page.addInitScript(() =>
      localStorage.setItem("lynvo:settings:media-view", "list")
    )
    await page.goto("/save")
    const row = page.locator("[data-nav-key]")
    await expect(row).toHaveCount(1)
    await expect
      .poll(() =>
        row.evaluate((element) => {
          const { x, y } = element.getBoundingClientRect()
          return document.elementFromPoint(x + 120, y + 30) === element
        })
      )
      .toBe(true)
    const box = await row.boundingBox()
    const point = { x: (box?.x ?? 0) + 120, y: (box?.y ?? 0) + 30 }

    const devtools = await page.context().newCDPSession(page)
    await devtools.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [point],
    })
    const menu = page.getByRole("menu")
    await expect(menu).toBeVisible()
    await devtools.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    })
    await page.waitForTimeout(400)
    await expect(menu).toBeVisible()
    await expect(page).toHaveURL(/\/save$/)
  })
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

test("menus and dialogs open right after the first click", async ({
  page,
  signIn,
}) => {
  await signIn("e2e-instant")
  await page.goto("/save", { waitUntil: "networkidle" })
  const measureOpening = (control: Locator, opened: string): Promise<number> =>
    control.evaluate(
      (element, selector) =>
        new Promise<number>((resolve) => {
          const clickedAt = performance.now()
          const check = () => {
            if (document.querySelector(selector)) {
              resolve(performance.now() - clickedAt)
              return
            }
            requestAnimationFrame(check)
          }
          element.dispatchEvent(new MouseEvent("click", { bubbles: true }))
          check()
        }),
      opened
    )
  const account = page.getByRole("button", { name: /e2e-instant/ })
  expect(await measureOpening(account, "[role=menu]")).toBeLessThan(250)
  const signOut = page.getByRole("menuitem", { name: "Sign out" })
  expect(
    await measureOpening(signOut, "[role=alertdialog], [role=dialog]")
  ).toBeLessThan(250)
})

test("a page stays in place until its transition starts", async ({
  page,
  signIn,
}) => {
  await signIn("e2e-instant")
  await saveLink(page, "https://files.example.com/Quiet.Harbor.2019.mkv")
  await page.goto("/save", { waitUntil: "networkidle" })
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document)
    document.startViewTransition = (update) => {
      const cards = document.querySelectorAll("[data-testid=gallery-save-item]")
      const { dataset } = document.documentElement
      dataset.cardsBefore = `${dataset.cardsBefore ?? ""}${cards.length}`
      return start(update)
    }
  })
  await page
    .getByRole("button", { name: /View Quiet.Harbor/ })
    .click({ position: { x: 20, y: 20 } })
  await expect(page.getByTestId("gallery-save-item")).toHaveCount(0)
  await expect(page.locator("html")).toHaveAttribute("data-cards-before", "1")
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

test("Sign out stays inactive until its script has loaded", async ({
  page,
  signIn,
}) => {
  await signIn("e2e-slow-sign-out")
  const scripts = Promise.withResolvers<undefined>()
  await page.route("**/assets/*.js", async (route) => {
    await scripts.promise
    await route.continue()
  })
  await page.goto("/auth/logout", { waitUntil: "commit" })
  const signOut = page.getByRole("button", { name: "Sign out" })
  await expect(signOut).toBeDisabled()
  scripts.resolve(undefined)
  await signOut.click()
  await page.waitForURL("/")
})

test("a link saved before the actions have loaded is kept", async ({
  context,
  page,
  signIn,
}) => {
  await signIn("e2e-early-save")
  const actions = Promise.withResolvers<undefined>()
  await context.route(/\/assets\/commands-.*\.js$/, async (route) => {
    await actions.promise
    await route.continue()
  })
  await page.goto("/save")
  await expect(page.getByText("No saved links yet")).toBeVisible()
  await page
    .getByLabel("Link", { exact: true })
    .fill("https://files.example.com/early-film.mkv")
  await page.getByRole("button", { name: "Save link" }).click()
  await expect(page.getByLabel("Saving link…")).toBeVisible()
  actions.resolve(undefined)
  await expect(
    page.getByRole("button", { name: "Open menu for early-film.mkv" })
  ).toBeVisible()
  await expect(
    page.getByTestId("gallery-save-item").getByRole("alert")
  ).toHaveText(/Unable to load links/)
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)
})

for (const view of ["gallery", "list"] as const) {
  test(`a cold ${view} shows saved items before the app downloads and reuses the response`, async ({
    page,
    signIn,
  }) => {
    await signIn(`e2e-early-${view}`)
    for (const episode of ["S01E01", "S01E02"]) {
      await saveLink(
        page,
        `https://files.example.com/Night.Harbor.${episode}.mkv`
      )
    }
    await page.addInitScript(
      (mode) => localStorage.setItem("lynvo:settings:media-view", mode),
      view
    )
    const scripts = Promise.withResolvers<undefined>()
    let requests = 0
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/data/links") {
        requests += 1
      }
    })
    await page.route("**/assets/*.js", async (route) => {
      await scripts.promise
      await route.continue()
    })
    await page.goto("/save", { waitUntil: "commit" })
    const buttons = page.locator("[data-library] [data-nav-key]")
    try {
      await expect(buttons).toHaveCount(view === "gallery" ? 1 : 2)
      await expect(buttons.first()).toBeVisible()
      await buttons.first().focus()
      if (view === "list") {
        await page.keyboard.press("ArrowDown")
        await expect(buttons.last()).toBeFocused()
      }
    } finally {
      scripts.resolve(undefined)
    }
    const live = page.locator("[data-nav-chunk] [data-nav-key]")
    await expect(live.last()).toBeFocused()
    expect(requests).toBe(1)
  })
}

test("a link typed before the scripts have loaded is kept", async ({
  page,
  signIn,
}) => {
  await signIn("e2e-early-typing")
  const scripts = Promise.withResolvers<undefined>()
  await page.route("**/assets/*.{js,css}", async (route) => {
    await scripts.promise
    await route.continue()
  })
  await page.goto("/save", { waitUntil: "commit" })
  const input = page.getByLabel("Link", { exact: true })
  await expect(input).toBeVisible()
  const library = page.locator("[data-library]")
  const top = await library.evaluate(
    (element) => element.getBoundingClientRect().top
  )
  await input.fill("https://files.example.com/typed-early.mkv")
  scripts.resolve(undefined)
  await expect(page.getByText("No saved links yet")).toBeVisible()
  expect(
    await library.evaluate((element) => element.getBoundingClientRect().top)
  ).toBe(top)
  await expect(input).toHaveValue("https://files.example.com/typed-early.mkv")
  await expect(input).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("button", { name: "Open menu for typed-early.mkv" })
  ).toBeVisible()
})

test("a save error is gone after leaving the page, and a link can be removed", async ({
  page,
  signIn,
}) => {
  await signIn("e2e-leave-and-remove")
  await page.goto("/save")
  await expect(page.getByText("No saved links yet")).toBeVisible()
  const input = page.getByLabel("Link", { exact: true })
  await input.fill("not a link")
  await page.keyboard.press("Enter")
  await expect(input).toHaveAttribute("aria-invalid", "true")
  await page.getByRole("button", { name: /@example\.com/ }).click()
  await page.getByRole("menuitem", { name: "Settings" }).click()
  await expect(input).toHaveCount(0)
  await page.goBack()
  await expect(input).toHaveAttribute("aria-invalid", "false")

  await input.fill("https://files.example.com/remove-me.mkv")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible()
  await page
    .getByRole("button", { name: "Open actions for remove me" })
    .click({ position: { x: 20, y: 20 } })
  await page.getByRole("menuitem", { name: "Remove saved link" }).click()
  await page.getByRole("button", { name: "Remove", exact: true }).click()
  await expect(page.getByText("No saved links yet")).toBeVisible()
})

test("settings tabs show the current page on a small screen", async ({
  page,
  signIn,
}) => {
  await signIn("e2e-settings-current-tab")
  await page.setViewportSize({ width: 393, height: 852 })
  await page.goto("/settings/storage")
  const tabs = page.getByRole("navigation", { name: "Settings sections" })
  await expect(tabs.getByRole("link", { name: "Storage" })).toBeInViewport({
    ratio: 1,
  })
})

test("settings tabs keep the scroll position", async ({ page, signIn }) => {
  await signIn("e2e-settings-tabs")
  await page.setViewportSize({ width: 1280, height: 700 })
  await page.goto("/settings/general")
  const tabs = page.getByRole("navigation", { name: "Settings sections" })
  const readScroll = () =>
    page.evaluate(async () => {
      await document.activeViewTransition?.finished
      return Math.round(window.scrollY)
    })
  await expect(
    page.getByRole("button", { name: /@example\.com/ })
  ).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 150))
  expect(await readScroll()).toBe(150)
  await tabs.getByRole("link", { name: "Plugins" }).dispatchEvent("click")
  await expect(
    page.getByRole("heading", { name: "Plugins", exact: true }).first()
  ).toBeVisible()
  expect(await readScroll()).toBe(150)
  await tabs.getByRole("link", { name: "Usage" }).dispatchEvent("click")
  await expect(
    page.getByRole("heading", { name: "Usage", exact: true }).first()
  ).toBeVisible()
  expect(await readScroll()).toBe(150)
})

test("the clipboard never suggests a Lynvo address", async ({
  context,
  page,
  signIn,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await signIn("e2e-clipboard")
  await page.goto("/save")
  const copy = async (url: string) => {
    await page.evaluate(async (text) => {
      await navigator.clipboard.writeText(text)
      window.dispatchEvent(new Event("focus"))
    }, url)
  }
  const suggestion = (url: string) => page.getByRole("button", { name: url })
  const outside = "https://files.example/copied.mkv"
  await copy(outside)
  await expect(suggestion(outside)).toBeVisible()
  await copy("https://lynvo.dg02002.workers.dev/docs/start-guide")
  await expect(suggestion("https://")).toHaveCount(0)
  await copy(outside)
  await expect(suggestion(outside)).toBeVisible()
  await copy("http://localhost:5173/save")
  await expect(suggestion("http")).toHaveCount(0)
})

test("a clipboard suggestion does not move the page and stays after a visit elsewhere", async ({
  context,
  page,
  signIn,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await signIn("e2e-clipboard")
  await page.goto("/save")
  const input = page.getByRole("textbox", { name: "Link" })
  await expect(page.getByText("No saved links yet")).toBeVisible()
  const before = await input.boundingBox()
  const copied = "https://files.example/copied.mkv"
  await page.evaluate(async (text) => {
    await navigator.clipboard.writeText(text)
    window.dispatchEvent(new Event("focus"))
  }, copied)
  const suggestion = page.getByRole("button", { name: copied })
  await expect(suggestion).toBeVisible()
  expect(await input.boundingBox()).toEqual(before)

  await page.goto("/settings/general")
  await page.goBack()
  await expect(suggestion).toBeVisible()
  expect(await input.boundingBox()).toEqual(before)
})

test("a changed setting shows even when a later refresh fails", async ({
  page,
  signIn,
}) => {
  await signIn("e2e-settings")
  const failAllButFirstRead = async (path: string): Promise<void> => {
    let reads = 0
    const laterRead = Promise.withResolvers<undefined>()
    await page.route(`**${path}`, async (route) => {
      if (route.request().method() !== "GET") {
        await route.continue()
        return
      }
      reads += 1
      if (reads === 1) {
        await laterRead.promise
        await route.continue()
        return
      }
      await route.fulfill({ status: 503, json: {} })
      laterRead.resolve(undefined)
    })
  }

  await page.goto("/settings/plugins")
  await page.getByRole("button", { name: "Lynvo Plugins" }).click()
  await page
    .getByRole("button", { name: /^Add domain for/ })
    .first()
    .click()
  const dialog = page.getByRole("dialog", { name: /^Add domain for/ })
  await dialog.getByLabel("Domain", { exact: true }).fill("index.example.com")
  await failAllButFirstRead("/api/plugin-domains")
  await dialog.getByRole("button", { name: "Add domain" }).click()
  await expect(page.getByRole("main")).toContainText("index.example.com")
  await expect(dialog).toBeHidden()

  await page.goto("/settings/storage")
  const period = page.getByRole("combobox", {
    name: "Delete saved links after",
  })
  await expect(period).toHaveText("30 days")
  await failAllButFirstRead("/api/data/storage-settings")
  await period.click()
  await page.getByRole("option", { name: "7 days" }).click()
  await expect(period).toHaveText("7 days")
  await expect(period).toBeEnabled()
})

test("opening a TV folder keeps the scrolled gallery still until it leaves", async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 960, height: 540 })
  await signIn("e2e-tv-folder")
  await saveLink(page, "https://files.example.com/night-harbor", {
    ...SHOW_FOLDER,
    openedUrls: [SHOW_FOLDER.files[1].url],
  })
  for (let index = 0; index < 10; index += 1) {
    await saveLink(page, `https://files.example.com/film-${index}.mkv`)
  }
  await page.addInitScript(() => {
    Object.defineProperty(window, "TVBro", { value: {} })
  })
  await page.goto("/save")
  const card = page.getByRole("button", { name: /View Night Harbor/ })
  await expect(page.locator("[data-library] [data-nav-key]")).toHaveCount(11)
  const expectBottomGap = async () => {
    const gap = await page
      .locator("[data-library] [data-nav-key]:focus")
      .evaluate(
        (element) => window.innerHeight - element.getBoundingClientRect().bottom
      )
    expect(gap).toBeGreaterThanOrEqual(31)
  }
  await page.locator("[data-library] [data-nav-key]").first().focus()
  await page.keyboard.press("ArrowDown")
  await expectBottomGap()
  await expect(
    page.locator("[data-library] [data-nav-key]").nth(5)
  ).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowUp")
  await expect(
    page.locator("[data-library] [data-nav-key]").nth(1)
  ).toBeFocused()
  await expect(page.locator("[data-site-header]")).toBeInViewport({ ratio: 1 })
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("ArrowDown")
  await expect(card).toBeFocused()
  await expectBottomGap()
  const before = await page.evaluate(() => window.scrollY)
  expect(before).toBeGreaterThan(0)
  await expect(page.locator("[data-site-header]")).not.toBeInViewport()
  await card.evaluate((element) => {
    const start = element.getBoundingClientRect().top
    const measure = () => {
      if (!element.isConnected) {
        return
      }
      const { top } = element.getBoundingClientRect()
      if (top !== start) {
        document.documentElement.dataset.galleryJump = String(top - start)
      }
      requestAnimationFrame(measure)
    }
    requestAnimationFrame(measure)
  })
  await page.keyboard.press("Enter")
  await expect(page.locator("[data-immersive-browser]")).toBeVisible()
  expect(
    await page.locator("html").getAttribute("data-gallery-jump")
  ).toBeNull()
  await expect(
    page.locator("[data-immersive-browser] [data-nav-key]").first()
  ).toBeVisible()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  const trigger = page.locator("[data-immersive-header] [aria-haspopup=menu]")
  for (const attempt of ["first", "repeat"]) {
    await test.step(attempt + " header menu open", async () => {
      await trigger.press("Enter")
      const items = page
        .getByRole("menu")
        .locator('[role^="menuitem"]:not([aria-disabled=true])')
      await expect(items.first()).toBeFocused()
      await expect(
        page.getByRole("menuitem", {
          name: /Copy Source link|Report issue|Change artwork/,
        })
      ).toHaveCount(0)
      await page.keyboard.press("ArrowDown")
      await expect(items.nth(1)).toBeFocused()
      await page.keyboard.press("Escape")
      await expect(trigger).toBeFocused()
    })
  }
  const episode = page.locator("[data-media-list-row]").first()
  const watched = page
    .locator('[data-media-list-row][data-row-state="opened"] [data-nav-key]')
    .first()
  await episode.locator("[data-nav-key]").focus()
  await expect(watched).toBeVisible()
  const tint = await watched.evaluate(
    (el) => getComputedStyle(el).backgroundColor
  )
  expect(tint).not.toBe("rgba(0, 0, 0, 0)")
  await page.keyboard.press("ArrowDown")
  await expect(watched).toBeFocused()
  await watched.evaluate((el) =>
    Promise.all(el.getAnimations().map((animation) => animation.finished)).then(
      () => undefined
    )
  )
  await expect(watched).toHaveCSS("outline-style", "solid")
  await expect(watched).toHaveCSS("background-color", tint)
  const episodeMenu = episode.locator("[aria-haspopup=menu]")
  const background = await episode.evaluate(
    (row) => getComputedStyle(row).backgroundColor
  )
  await episodeMenu.press("Enter")
  await expect(page.getByRole("menu")).toBeVisible()
  await expect(
    page.getByRole("menuitem", { name: "Copy link", exact: true })
  ).toHaveCount(0)
  await expect(episode).not.toHaveCSS("background-color", background)
  await page.keyboard.press("Escape")
  await expect(episodeMenu).toBeFocused()
  await expect(episode).toHaveCSS("background-color", background)
  await episodeMenu.press("Enter")
  await page
    .getByRole("menuitem", { name: "Select", exact: true })
    .press("Enter")
  const header = page.locator("[data-immersive-header]")
  const selectAll = header.getByRole("button", { name: "Select all" })
  const remove = header.getByRole("button", { name: /Delete/ })
  await expect(selectAll).toBeVisible()
  for (const button of [selectAll, remove]) {
    await expect(button).toHaveCSS("border-radius", "0px")
    expect(
      await button.evaluate(
        (element) =>
          "offsetHeight" in element &&
          element.offsetHeight === element.parentElement?.clientHeight &&
          element.offsetWidth === element.parentElement?.clientWidth
      )
    ).toBe(true)
  }
  await selectAll.focus()
  await page.keyboard.press("ArrowRight")
  await expect(remove).toBeFocused()
  await header.getByRole("button", { name: "Cancel" }).press("Enter")
  await expect(trigger).toBeVisible()
  await page.goBack()
  await expect(card).toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(before)
})

test("TV settings use the header and two independently scrollable panes", async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 960, height: 540 })
  await signIn("e2e-tv-settings")
  await page.addInitScript(() => {
    Object.defineProperty(window, "TVBro", { value: {} })
  })
  await page.goto("/settings/general")
  const actions = page.getByRole("navigation", { name: "Settings actions" })
  const general = page.getByRole("link", { name: "General", exact: true })
  const panel = page.locator('[data-settings-panes] > [data-nav-region="list"]')
  await expect(actions.getByRole("link", { name: "Settings" })).toHaveCount(0)
  await expect(page.locator("header h1")).toHaveText("Settings")
  await expect(general).toBeFocused()
  for (const width of [640, 1280, 960]) {
    await page.setViewportSize({ width, height: 540 })
    await expect(general).toBeInViewport()
    await expect(panel).toBeInViewport({ ratio: 1 })
    await expect(
      actions.getByRole("button", { name: "Sign out" })
    ).toBeInViewport({ ratio: 1 })
    expect(
      await panel.evaluate(
        (element) => element.scrollWidth <= element.clientWidth
      )
    ).toBe(true)
  }
  await page.keyboard.press("ArrowUp")
  await expect(actions.getByRole("link", { name: "Save" })).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(
    actions.getByRole("button", { name: "Remote Play" })
  ).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(general).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(panel.locator(":focus")).toHaveCount(1)
  const appearance = panel.getByRole("combobox", { name: "Appearance" })
  const quality = panel.getByRole("combobox", { name: "Video quality" })
  const popup = page.getByRole("listbox")
  await expect(appearance).toBeFocused()
  await expect(popup).toHaveCount(0)
  await expect(
    panel.locator("[data-settings-row]").filter({ hasText: "Appearance" })
  ).toHaveCSS("outline-style", "solid")
  await expect(appearance).toHaveCSS("outline-style", "none")
  await page.keyboard.press("ArrowRight")
  await expect(popup).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(appearance).toBeFocused()
  await page.keyboard.press("ArrowDown")
  const firstSwitch = panel.getByRole("switch").first()
  await expect(firstSwitch).toBeFocused()
  await expect(firstSwitch).toHaveCSS("outline-style", "none")
  await expect(panel.locator("[data-settings-row]:focus-within")).toHaveCSS(
    "outline-style",
    "solid"
  )
  await page.keyboard.press("ArrowDown")
  await expect(quality).toBeFocused()
  await expect(popup).toHaveCount(0)
  await page.keyboard.press("ArrowDown")
  await expect(panel.getByRole("switch").nth(1)).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await expect(quality).toBeFocused()
  await expect(popup).toHaveCount(0)
  await page.keyboard.press("Enter")
  await expect(popup).toBeVisible()
  await page.keyboard.press("ArrowDown")
  await expect(popup).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(popup).toHaveCount(0)
  await expect(quality).toBeFocused()
  const tabPosition = await general.boundingBox()
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("ArrowDown")
  const gallery = panel.getByRole("radio", { name: "Gallery view" })
  const list = panel.getByRole("radio", { name: "List view" })
  await expect(gallery).toBeFocused()
  const card = gallery.locator("..")
  await expect(card).toBeInViewport({ ratio: 1 })
  await expect(card).toHaveCSS("outline-style", "solid")
  await page.keyboard.press("ArrowDown")
  await expect(gallery).toBeFocused()
  expect(
    await panel.evaluate(
      (pane) => pane.scrollHeight - pane.clientHeight - pane.scrollTop
    )
  ).toBeLessThanOrEqual(1)
  const checked = await gallery.isChecked()
  await page.keyboard.press("ArrowLeft")
  await expect(list).toBeFocused()
  expect(await gallery.isChecked()).toBe(checked)
  await page.keyboard.press("Enter")
  await expect(list).toBeChecked()
  await page.keyboard.press("ArrowRight")
  await expect(gallery).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await expect(panel.getByRole("switch").nth(2)).toBeFocused()
  expect(await panel.evaluate((element) => element.scrollTop)).toBeGreaterThan(
    0
  )
  expect(await general.boundingBox()).toEqual(tabPosition)
  await page.keyboard.press("ArrowLeft")
  await expect(general).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/settings\/account/)
  await expect(
    page.getByRole("link", { name: "Account", exact: true })
  ).toHaveAttribute("aria-current", "page")
})

test("TV settings allow reading each pane with the D-pad", async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 960, height: 540 })
  await signIn("e2e-tv-settings")
  await page.addInitScript(() =>
    Object.defineProperty(window, "TVBro", { value: {} })
  )
  const pane = page.locator("[data-settings-panes] > [data-nav-region=list]")
  for (const section of [
    "usage",
    "account",
    "plugins",
    "proxy",
    "storage",
    "player",
    "security",
    "security/active-sessions",
    "general",
  ]) {
    await test.step(section, async () => {
      await page.goto("/settings/" + section)
      const active = page.locator(
        "[data-nav-region=sidebar] [aria-current=page]"
      )
      if (section === "security/active-sessions") {
        await expect(pane.locator("[data-nav-back]")).toBeFocused()
        await page.keyboard.press("ArrowLeft")
      }
      await expect(active).toBeFocused()
      if (section === "usage") {
        await expect(
          pane.locator("[data-settings-meter]").first()
        ).toBeVisible()
      }
      await expect(
        pane.getByRole("button", { name: /^(Expand|Collapse) / })
      ).toHaveCount(0)
      await page.keyboard.press("ArrowRight")
      await expect(pane.locator(":focus")).toHaveCount(1)
      if (section === "player") {
        await page.keyboard.press("Enter")
        const options = page.getByRole("option")
        await page.keyboard.press("Home")
        await expect(options.first()).toBeFocused()
        await expect(options.first()).toHaveCSS("outline-offset", "-4px")
        await page.keyboard.press("End")
        await expect(options.last()).toBeFocused()
        await expect(options.last()).toHaveCSS("outline-offset", "-4px")
        await page.keyboard.press("Escape")
        await expect(pane.getByRole("combobox").first()).toBeFocused()
      }
      if (section === "usage") {
        const groups = pane.locator("[data-usage-group]")
        await expect(groups.first()).toBeFocused()
        await expect(groups.first()).toHaveCSS("outline-style", "solid")
        await expect(
          groups.first().locator("[data-settings-meter]")
        ).toBeVisible()
        await page.keyboard.press("ArrowDown")
        await expect(pane.locator("[data-usage-group] :focus")).toHaveCount(0)
      }
      for (let i = 0; i < 50; i++) {
        const previous = await pane.locator(":focus").elementHandle()
        await page.keyboard.press("ArrowDown")
        if (await previous?.evaluate((el) => el === document.activeElement)) {
          break
        }
      }
      await expect(pane.locator(":focus")).toHaveCount(1)
      expect(
        await pane.evaluate(
          (el) => el.scrollHeight - el.scrollTop - el.clientHeight
        )
      ).toBeLessThanOrEqual(1)
      for (
        let i = 0;
        i < 6 &&
        !(await active.evaluate((el) => el === document.activeElement));
        i++
      ) {
        await page.keyboard.press("ArrowLeft")
      }
      await expect(active).toBeFocused()
    })
  }
})

test("TV Proxy key actions only open on activation", async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 960, height: 540 })
  await signIn("e2e-tv-settings")
  await page.addInitScript(() => {
    Object.defineProperty(window, "TVBro", { value: {} })
  })
  await page.route("**/api/proxy", (route) =>
    route.fulfill({
      json: {
        provider: "scrape-do",
        hasKey: true,
        balanceRemaining: 80,
        balanceLimit: 100,
        balanceCheckedAt: null,
      },
    })
  )
  await page.goto("/settings/proxy")
  const trigger = page.getByRole("button", { name: "Scrape.do key actions" })
  const menu = page.getByRole("menu")
  await expect(trigger).toBeVisible()
  await page.keyboard.press("ArrowRight")
  await expect(trigger).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await expect(trigger).toBeFocused()
  await expect(menu).toHaveCount(0)
  await page.keyboard.press("ArrowDown")
  await expect(
    page.getByRole("button", { name: "Refresh Scrape.do credits" })
  ).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await expect(trigger).toBeFocused()
  await expect(menu).toHaveCount(0)
  await page.keyboard.press("Enter")
  await expect(page.getByRole("menuitem", { name: "Change key" })).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(trigger).toBeFocused()
})
