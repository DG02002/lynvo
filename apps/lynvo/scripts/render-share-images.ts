import { createHash } from "node:crypto"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { parseArgs } from "node:util"

import { record, text } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { chromium } from "playwright"
import type { BrowserContext, Page } from "playwright"
import sharp from "sharp"

import { getShareImagePath } from "../app/lib/page-head.ts"
import {
  CHART_CAPTURE_STYLE,
  CODE_CAPTURE_STYLE,
  drawShareCard,
  HOME_CAPTURE_STYLE,
} from "./share-card.ts"
import type { ShareCard } from "./share-card.ts"

const APP_DIRECTORY = path.resolve(import.meta.dirname, "..")
const BUILD_DIRECTORY = path.join(
  APP_DIRECTORY,
  ".cloudflare/output/v1/workers/default/assets"
)
const MANIFEST_PATH = path.join(
  import.meta.dirname,
  "share-images-manifest.json"
)
const HERO_IMAGE = "images/homepage/home-hero-app.webp"
const FONT_PATH = path.join(
  APP_DIRECTORY,
  "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2"
)
const SIZE = { width: 1200, height: 630 }
const ORIGIN = "http://lynvo.test"
const PLUGIN_ASSETS_PREFIX = "/lynvo-plugin-server-assets/"
const PLUGIN_ASSETS_DIRECTORY = path.resolve(
  APP_DIRECTORY,
  "../lynvo-plugin-server/public"
)
const PARALLEL_PAGES = 6

const { values: options } = parseArgs({
  options: { check: { type: "boolean", default: false } },
})

const parseShareCards: (serialized: string) => ReadonlyArray<ShareCard> =
  JSON.parse

const readShareCards = async (): Promise<ReadonlyArray<ShareCard>> => {
  const serialized = await readFile(
    path.join(APP_DIRECTORY, ".cache/prerender/share-cards.json"),
    "utf8"
  ).catch(() => {
    throw new Error(
      'Run "pnpm build" first. The pictures show the built pages.'
    )
  })
  return parseShareCards(serialized)
}

const readBuiltPage = async (pagePath: string): Promise<string> =>
  await readFile(
    path.join(
      BUILD_DIRECTORY,
      pagePath === "/" ? "index.html" : `${pagePath.slice(1)}.html`
    ),
    "utf8"
  )

const readShownContent = async ({
  path: pagePath,
  visual,
}: ShareCard): Promise<string | Buffer> => {
  if (visual.kind === "home") {
    const heading = /<h1[\s\S]*?<\/h1>/.exec(await readBuiltPage(pagePath))
    const image = await readFile(path.join(BUILD_DIRECTORY, HERO_IMAGE))
    return Buffer.concat([Buffer.from(heading?.[0] ?? ""), image])
  }
  if (visual.kind === "chart") {
    const chart = /<figure[\s\S]*?<\/figure>/.exec(
      await readBuiltPage(pagePath)
    )
    return chart?.[0] ?? ""
  }
  if (visual.kind === "code") {
    const builtPage = await readBuiltPage(pagePath)
    return [...builtPage.matchAll(/<pre[\s\S]*?<\/pre>/g)].join("")
  }
  return visual.kind === "cover" || visual.kind === "screenshot"
    ? await readFile(path.join(BUILD_DIRECTORY, visual.source))
    : JSON.stringify(visual)
}

const cardTemplate = await readFile(
  path.join(import.meta.dirname, "share-card.ts")
)

const hashCard = async (card: ShareCard): Promise<string> =>
  createHash("sha256")
    .update(cardTemplate)
    .update(JSON.stringify([card.path, card.title, card.description]))
    .update(await readShownContent(card))
    .digest("hex")
    .slice(0, 16)

const captureCode = async (page: Page, pagePath: string): Promise<string> => {
  await page.emulateMedia({ colorScheme: "dark" })
  await page.goto(pagePath, { waitUntil: "networkidle" })
  await page.addStyleTag({ content: CODE_CAPTURE_STYLE })
  const blocks = await page
    .locator('figure:has([data-slot="code-block"])')
    .all()
  const sizes = await Promise.all(
    blocks.map(async (block) => (await block.boundingBox())?.height ?? 0)
  )
  const longest = blocks[sizes.indexOf(Math.max(...sizes))]
  if (!longest) {
    throw new Error(`${pagePath} has no code to show.`)
  }
  const picture = await longest.screenshot()
  await page.emulateMedia({ colorScheme: "light" })
  return `data:image/png;base64,${picture.toString("base64")}`
}

const openPage = async (page: Page, card: ShareCard): Promise<void> => {
  const { kind } = card.visual
  if (kind === "home" || kind === "chart") {
    await page.goto(card.path, { waitUntil: "networkidle" })
    await page.addStyleTag({
      content: kind === "home" ? HOME_CAPTURE_STYLE : CHART_CAPTURE_STYLE,
    })
    return
  }
  const code = kind === "code" ? await captureCode(page, card.path) : undefined
  await page.route(`${ORIGIN}/__card`, (route) =>
    route.fulfill({ contentType: "text/html", body: drawShareCard(card, code) })
  )
  await page.goto("/__card")
}

const renderCard = async (
  context: BrowserContext,
  card: ShareCard
): Promise<void> => {
  const page = await context.newPage()
  await openPage(page, card)
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      [...document.images]
        .values()
        .filter((image) => {
          const { top, width } = image.getBoundingClientRect()
          return width > 0 && top < innerHeight
        })
        .map((image) => image.decode().catch(() => undefined))
        .toArray()
    )
  })
  const file = path.join(APP_DIRECTORY, "public", getShareImagePath(card.path))
  await mkdir(path.dirname(file), { recursive: true })
  await sharp(await page.screenshot())
    .resize(SIZE)
    .jpeg({ quality: 88, chromaSubsampling: "4:4:4", mozjpeg: true })
    .toFile(file)
  await page.close()
}

const renderNext = async (
  context: BrowserContext,
  waiting: Iterator<ShareCard>
): Promise<void> => {
  const next = waiting.next()
  if (!next.done) {
    await renderCard(context, next.value)
    await renderNext(context, waiting)
  }
}

const renderCards = async (cards: ReadonlyArray<ShareCard>): Promise<void> => {
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({
      baseURL: ORIGIN,
      colorScheme: "light",
      deviceScaleFactor: 2,
      viewport: SIZE,
    })
    await context.route(`${ORIGIN}/**`, async (route) => {
      const { pathname } = new URL(route.request().url())
      if (pathname === "/__inter.woff2") {
        await route.fulfill({ path: FONT_PATH })
        return
      }
      if (pathname.startsWith(PLUGIN_ASSETS_PREFIX)) {
        await route.fulfill({
          path: path.join(
            PLUGIN_ASSETS_DIRECTORY,
            pathname.slice(PLUGIN_ASSETS_PREFIX.length)
          ),
        })
        return
      }
      const file = path.extname(pathname) ? pathname : `${pathname}.html`
      await route
        .fulfill({
          path: path.join(
            BUILD_DIRECTORY,
            pathname === "/" ? "index.html" : file
          ),
        })
        .catch(() => route.fulfill({ status: 404 }))
    })
    const waiting = cards.values()
    await Promise.all(
      Array.from({ length: PARALLEL_PAGES }, () => renderNext(context, waiting))
    )
  } finally {
    await browser.close()
  }
}

const readManifest = async (): Promise<Readonly<Record<string, string>>> =>
  record(text).parse(
    JSON.parse(await readFile(MANIFEST_PATH, "utf8").catch(() => "{}"))
  )

const [cards, manifest] = await Promise.all([readShareCards(), readManifest()])
const hashes = Object.fromEntries(
  await Promise.all(
    cards.map(async (card) => [card.path, await hashCard(card)] as const)
  )
)
const stale = cards.filter((card) => manifest[card.path] !== hashes[card.path])
const removed = Object.keys(manifest).filter((pagePath) => !hashes[pagePath])

if (options.check) {
  if (stale.length > 0 || removed.length > 0) {
    const paths = [...stale.map((card) => card.path), ...removed]
    process.stderr.write(
      `Run "pnpm images:share". Out-of-date link previews:\n${paths.join("\n")}\n`
    )
    process.exitCode = 1
  }
} else {
  await renderCards(stale)
  await Promise.all(
    removed.map((pagePath) =>
      rm(path.join(APP_DIRECTORY, "public", getShareImagePath(pagePath)), {
        force: true,
      })
    )
  )
  await writeFile(MANIFEST_PATH, `${JSON.stringify(hashes, null, 2)}\n`)
  process.stdout.write(`Drew ${stale.length} link previews.\n`)
}
