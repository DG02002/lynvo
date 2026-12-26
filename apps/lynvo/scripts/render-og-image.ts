import { readFile } from "node:fs/promises"
import path from "node:path"

import { chromium } from "playwright"
import sharp from "sharp"

const APP_DIRECTORY = path.resolve(import.meta.dirname, "..")
const OUTPUT_PATH = path.join(
  APP_DIRECTORY,
  "public/images/og/lynvo-1200x630.png"
)

const readDataUrl = async (file: string, type: string): Promise<string> => {
  const content = await readFile(path.join(APP_DIRECTORY, file))
  return `data:${type};base64,${content.toString("base64")}`
}

const [font, screenshot] = await Promise.all([
  readDataUrl(
    "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
    "font/woff2"
  ),
  readDataUrl("public/images/homepage/home-hero-app-1600.webp", "image/webp"),
])

const page = `<!doctype html>
<style>
  @font-face { font-family: Inter; src: url(${font}); font-weight: 100 900; }
  body { margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative;
    background: #fff; color: #0a0a0a; font-family: Inter; }
  strong { position: absolute; left: 64px; top: 52px; font-size: 30px; letter-spacing: -0.03em; }
  h1 { position: absolute; left: 64px; top: 104px; margin: 0; width: 900px;
    font-size: 68px; line-height: 1.04; font-weight: 400; letter-spacing: -0.045em; }
  img { position: absolute; left: 0; top: 296px; width: 1200px; }
</style>
<strong>Lynvo</strong>
<h1>Save it here. Open it in an Android player.</h1>
<img src="${screenshot}" alt="">`

const browser = await chromium.launch()
try {
  const tab = await browser.newPage({
    viewport: { width: 1200, height: 630 },
  })
  await tab.setContent(page, { waitUntil: "load" })
  await tab.evaluate(async () => {
    await document.fonts.ready
  })
  await sharp(await tab.screenshot())
    .png({ palette: true, quality: 90, compressionLevel: 9 })
    .toFile(OUTPUT_PATH)
} finally {
  await browser.close()
}
