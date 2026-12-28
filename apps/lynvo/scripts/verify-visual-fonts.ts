import { mkdir, readFile } from "node:fs/promises"
import path from "node:path"

import { chromium } from "playwright"
import type { Browser } from "playwright"
import sharp from "sharp"

import { readLocalAppOrigin } from "./local-origin.ts"

const APP_DIRECTORY = path.resolve(import.meta.dirname, "..")
const OUTPUT_DIRECTORY = path.join(APP_DIRECTORY, ".screenshots/font-diff")
const ORIGINAL_FONTS = path.join(
  APP_DIRECTORY,
  "node_modules/@fontsource-variable/inter"
)
const VIEWPORT = { width: 1280, height: 1600 }
const ORIGINAL_WEIGHTS = "100 900"
const SUBSET_WEIGHTS = "400 700"
const CHANNEL_TOLERANCE = 32
const PAGES = [
  "/",
  "/pricing",
  "/save",
  "/docs/start-guide",
  "/settings/plugins",
]
const COLOR_SCHEMES = ["light", "dark"] as const

type ColorScheme = (typeof COLOR_SCHEMES)[number]

const readOriginalFaces = async (): Promise<string> => {
  const css = await readFile(path.join(ORIGINAL_FONTS, "index.css"), "utf8")
  const files = new Set(css.match(/inter-[\w-]+\.woff2/g))
  const fonts = await Promise.all(
    [...files].map(async (file) => {
      const content = await readFile(path.join(ORIGINAL_FONTS, "files", file))
      return [file, content.toString("base64")] as const
    })
  )
  return fonts.reduce(
    (faces, [file, content]) =>
      faces.replace(`./files/${file}`, `data:font/woff2;base64,${content}`),
    css
  )
}

const removeFontFaces = (): void => {
  for (const sheet of document.styleSheets) {
    for (let index = sheet.cssRules.length - 1; index >= 0; index -= 1) {
      if (sheet.cssRules[index]?.type === CSSRule.FONT_FACE_RULE) {
        sheet.deleteRule(index)
      }
    }
  }
}

const capture = async (
  browser: Browser,
  url: URL,
  { colorScheme, faces }: { colorScheme: ColorScheme; faces?: string }
): Promise<Buffer> => {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    colorScheme,
    reducedMotion: "reduce",
    bypassCSP: true,
  })
  const page = await context.newPage()
  const response = await page.goto(url.href, { waitUntil: "networkidle" })
  if (!response?.ok()) {
    throw new Error(`${url.pathname} answered ${response?.status()}.`)
  }
  if (faces) {
    await page.evaluate(removeFontFaces)
    await page.addStyleTag({ content: faces })
  }
  const loadedWeights = await page.evaluate(async () => {
    document.body.getBoundingClientRect()
    await document.fonts.ready
    return [...document.fonts].flatMap((face) =>
      face.status === "loaded" ? [face.weight] : []
    )
  })
  const expectedWeights = faces ? ORIGINAL_WEIGHTS : SUBSET_WEIGHTS
  if (!loadedWeights.includes(expectedWeights)) {
    throw new Error(`${url.pathname} did not load Inter ${expectedWeights}.`)
  }
  const screenshot = await page.screenshot({ animations: "disabled" })
  await context.close()
  return screenshot
}

const compare = async (before: Buffer, after: Buffer, output: string) => {
  const [left, right] = await Promise.all(
    [before, after].map((image) =>
      sharp(image).greyscale().raw().toBuffer({ resolveWithObject: true })
    )
  )
  if (!left || !right) {
    throw new Error("A screenshot is missing.")
  }
  const difference = Buffer.alloc(left.data.length)
  let changed = 0
  for (const [index, value] of left.data.entries()) {
    if (Math.abs(value - (right.data[index] ?? 0)) > CHANNEL_TOLERANCE) {
      difference[index] = 255
      changed += 1
    }
  }
  if (changed > 0) {
    const { width, height } = left.info
    await sharp(difference, { raw: { width, height, channels: 1 } })
      .png()
      .toFile(output)
  }
  return changed
}

const origin = readLocalAppOrigin()
const faces = await readOriginalFaces()
await mkdir(OUTPUT_DIRECTORY, { recursive: true })
const browser = await chromium.launch()
try {
  const results = await Promise.all(
    PAGES.flatMap((pathname) =>
      COLOR_SCHEMES.map(async (colorScheme) => {
        const url = new URL(pathname, origin)
        const [before, after] = await Promise.all([
          capture(browser, url, { colorScheme, faces }),
          capture(browser, url, { colorScheme }),
        ])
        const name = `${pathname.replaceAll("/", "-").slice(1) || "home"}-${colorScheme}`
        const changed = await compare(
          before,
          after,
          path.join(OUTPUT_DIRECTORY, `${name}.png`)
        )
        return `${name}: ${changed} changed pixels`
      })
    )
  )
  process.stdout.write(`${results.join("\n")}\n`)
} finally {
  await browser.close()
}
