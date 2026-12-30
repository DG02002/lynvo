import path from "node:path"

import { documentationSections } from "../app/features/site/docs/docs-sections.ts"
import screenshotFrameSpec from "../app/features/site/home/screenshot-frame-spec.json" with { type: "json" }
import palettes from "../app/features/site/home/screenshot-palettes.json" with { type: "json" }
import type { ShareRow, ShareVisual } from "../app/prerender/share-visual.ts"
import screenshotManifest from "./screenshot-manifest.json" with { type: "json" }

export interface ShareCard {
  readonly path: string
  readonly title: string
  readonly description: string
  readonly visual: ShareVisual
}

interface ScreenPart {
  readonly area: Area
  readonly radius: number
}

interface Area {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

const { frame } = screenshotFrameSpec
const PANEL = { width: 610, height: 630, margin: 36 }
const SCREENSHOT_WIDTH = 2940
const COVER_SIDE = { source: 140, width: 93.4 }

const PHONE_FRAME: Area = { x: 1126, y: 74, width: 690, height: 1506 }
const settingsPanel = (height: number): Area => ({
  x: 1212,
  y: 496,
  width: 968,
  height,
})

const FLOATING_PARTS: Readonly<Record<string, ScreenPart>> = {
  "remote-play-connect": {
    area: { x: 1078, y: 434, width: 788, height: 788 },
    radius: 48,
  },
  "saving-links-input": { area: PHONE_FRAME, radius: 28 },
}
const ZOOM = 0.56
const ZOOMED_AREAS: Readonly<Record<string, Area>> = {
  "android-tv-gallery": { x: 176, y: 265, width: 2580, height: 1285 },
  "android-tv-tv-bro": { x: 176, y: 340, width: 2580, height: 1210 },
  "library-gallery-view": { x: 196, y: 484, width: 2550, height: 1066 },
}
const FRAMED_AREAS: Readonly<Record<string, Area>> = {
  "opening-links-folder-browser": { x: 804, y: 88, width: 980, height: 476 },
  "settings-account": settingsPanel(396),
  "settings-general": settingsPanel(674),
  "settings-player": settingsPanel(570),
  "settings-plugins": settingsPanel(700),
  "settings-proxy": settingsPanel(608),
  "settings-security-sessions": settingsPanel(950),
  "settings-storage": settingsPanel(500),
  "settings-usage": settingsPanel(650),
}

export const CODE_CAPTURE_STYLE = `
  figure:has([data-slot="code-block"]) { width: 840px !important; margin: 0 !important; border: 0 !important; border-radius: 0 !important; background: #000; }
  figure:has([data-slot="code-block"]) button { visibility: hidden; }
  header[data-site-header] { display: none !important; }
`

export const HOME_CAPTURE_STYLE = `
  *, *::before, *::after { animation: none !important; transition: none !important; }
  header[data-site-header] a[href^="/auth"], header[data-site-header] button { visibility: hidden; }
  section:has(h1) { padding-top: 64px !important; gap: 28px !important; }
  section:has(h1) div { max-width: none; }
  section:has(h1) h1 { margin: 0; font-size: 58px; line-height: 1.15; white-space: nowrap; }
  section:has(h1) h1 + p { display: none; }
`

export const CHART_CAPTURE_STYLE = `
  *, *::before, *::after { animation: none !important; transition: none !important; }
  body { overflow: hidden; }
  header { display: none !important; }
  figure:has(.changelog-aurora) > div {
    position: fixed; inset: 0; z-index: 9999; border-radius: 0; padding: 56px 64px;
    display: grid; grid-template-columns: 400px 1fr; column-gap: 56px; align-items: end;
  }
  figure:has(.changelog-aurora) ul { margin: 0; gap: 16px; }
  figure:has(.changelog-aurora) ul div:has(> .changelog-aurora-beam) { height: 380px; }
`

const escapeText = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;")

const keepHyphenatedWords = (value: string): string =>
  value.replaceAll(/\w+-\w+/g, "<nobr>$&</nobr>")

const drawLabel = (pagePath: string): string => {
  const section = documentationSections.find(({ root }) =>
    pagePath.startsWith(`${root}/`)
  )
  const sectionLabel = section ? `<span>${section.shortLabel}</span>` : ""
  return `<p class="label"><img src="/favicon.svg" alt=""><strong>Lynvo</strong>${sectionLabel}</p>`
}

const drawAurora = ({
  baseStart,
  baseEnd,
  upperRight,
  lowerLeft,
}: (typeof palettes)["aurora-035"]): string => `
  <div class="aurora" style="background: linear-gradient(135deg, ${frame.color}, ${baseStart})">
    <i style="--color: ${upperRight}"></i>
    <i style="--color: ${baseEnd}"></i>
    <i style="--color: ${lowerLeft}"></i>
  </div>`

const BLUE_AURORA = drawAurora(palettes["aurora-035"])

const drawArea = (
  source: string,
  area: Area,
  {
    width,
    radius,
    className,
  }: { width: number; radius: number; className: string }
): string => {
  const scale = width / area.width
  return `
    <div class="${className}" style="width: ${width}px; height: ${area.height * scale}px; border-radius: ${radius}px">
      <img src="${source}" alt="" style="width: ${SCREENSHOT_WIDTH * scale}px; left: ${-area.x * scale}px; top: ${-area.y * scale}px">
    </div>`
}

const fitWidth = (area: Area): number =>
  Math.min(
    PANEL.width - PANEL.margin * 2,
    ((PANEL.height - PANEL.margin * 2) * area.width) / area.height
  )

const drawScreen = (source: string, name: string): string => {
  const floatingPart = FLOATING_PARTS[name]
  if (floatingPart) {
    const { area, radius } = floatingPart
    const width = fitWidth(area)
    return drawArea(source, area, {
      width,
      radius: (radius * width) / area.width,
      className: "screen",
    })
  }
  const zoomed = ZOOMED_AREAS[name]
  if (zoomed) {
    return `<div class="window bleeding">${drawArea(source, zoomed, {
      width: zoomed.width * ZOOM,
      radius: frame.screenRadiusCssPixels,
      className: "content",
    })}</div>`
  }
  const content = FRAMED_AREAS[name]
  if (!content) {
    throw new Error(`Choose which part of ${name} its link preview shows.`)
  }
  const width = fitWidth(content) - frame.paddingCssPixels * 2
  return `<div class="window">${drawArea(source, content, {
    width,
    radius: frame.screenRadiusCssPixels,
    className: "content",
  })}</div>`
}

const findTheme = (name: string): string | undefined => {
  const shot = screenshotManifest.shots.find(
    (candidate) => candidate.name === name
  )
  return typeof shot?.framing === "object" ? shot.framing.theme : undefined
}

const drawScreenshot = (source: string): string => {
  const name = path.basename(source).replace(/-[\w-]{8}\.webp$/, "")
  const theme = findTheme(name)
  const palette = Object.entries(palettes).find(([key]) => key === theme)?.[1]
  if (!palette) {
    throw new Error(`Screenshot is not in the manifest: ${name}`)
  }
  return `${drawAurora(palette)}${drawScreen(source, name)}`
}

const drawRow = ({ label, icon, image, detail }: ShareRow): string => {
  const isMonochrome = image?.includes("direct-media")
  const picture = image
    ? `<img src="${image}" alt=""${isMonochrome ? ' class="inverted"' : ""}>`
    : icon
  return `<li>${picture ?? ""}<span>${escapeText(label)}</span>${detail ? `<b>${escapeText(detail)}</b>` : ""}</li>`
}

const drawVisual = (visual: ShareVisual, code?: string): string => {
  switch (visual.kind) {
    case "cover":
      return `<div class="cover" style="border-image-source: url(${visual.source})"></div>`
    case "screenshot":
      return `<div class="panel">${drawScreenshot(visual.source)}</div>`
    case "code":
      return `<div class="panel">${BLUE_AURORA}<div class="window bleeding"><img src="${code}" alt=""></div></div>`
    case "rows":
      return `<div class="panel">${BLUE_AURORA}<div class="window rows"><header>${visual.icon}${escapeText(visual.title)}</header><ul>${visual.rows.map(drawRow).join("")}</ul></div></div>`
    case "title":
      return BLUE_AURORA
    default:
      return ""
  }
}

const getTitleSize = ({ title, visual }: ShareCard): number => {
  if (visual.kind === "title") {
    return title.length > 28 ? 80 : 104
  }
  return title.length > 28 ? 56 : 72
}

const drawText = (card: ShareCard): string => `
  <div class="text">
    ${drawLabel(card.path)}
    <div>
      <h1 style="font-size: ${getTitleSize(card)}px">${escapeText(card.title)}</h1>
      <p class="description">${keepHyphenatedWords(escapeText(card.description))}</p>
    </div>
  </div>`

const CARD_STYLE = `
  @font-face { font-family: Inter; src: url("/__inter.woff2"); font-weight: 100 900; }
  :root { --color-telegram-500: #2aabee; --color-telegram-600: #229ed9; --color-mark-white: #fff; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { width: 1200px; height: 630px; overflow: hidden; position: relative; background: #fff; color: #000; font-family: Inter; }
  .cover { width: 100%; height: 100%; border: 0 solid; border-width: 0 ${COVER_SIDE.width}px; border-image-slice: 0 ${COVER_SIDE.source} fill; border-image-repeat: stretch; }
  .text { position: absolute; inset: 0 auto 0 0; width: ${1200 - PANEL.width}px; padding: 60px 40px 60px 64px; display: flex; flex-direction: column; justify-content: space-between; }
  .label { display: flex; align-items: center; font-size: 32px; }
  .label img { width: 36px; height: 36px; margin-right: 12px; }
  .label strong { font-weight: 700; letter-spacing: -0.04em; }
  .label span { margin-left: 18px; padding-left: 18px; border-left: 2px solid #d9d9de; line-height: 1; letter-spacing: -0.025em; color: #737373; }
  h1 { line-height: 1.06; font-weight: 400; letter-spacing: -0.04em; text-wrap: balance; }
  .description { margin-top: 22px; font-size: 25px; line-height: 1.42; color: #5c5c66; text-wrap: pretty; }
  .title-card { color: #fff; background: ${frame.color}; }
  .title-card .text { width: 100%; padding: 60px 64px; z-index: 1; }
  .title-card .label img { filter: invert(1); }
  .title-card .label span { border-color: rgb(255 255 255 / 30%); color: rgb(255 255 255 / 75%); }
  .title-card h1 { max-width: 1000px; }
  .title-card .description { max-width: 820px; font-size: 30px; color: rgb(255 255 255 / 85%); }
  .title-card .aurora i { width: 380px; height: 1300px; filter: blur(80px); }
  .title-card .aurora i:nth-of-type(1) { left: 1010px; top: -480px; }
  .title-card .aurora i:nth-of-type(2) { left: 720px; top: -520px; }
  .title-card .aurora i:nth-of-type(3) { left: 400px; top: -760px; }
  .panel { position: absolute; inset: 0 0 0 auto; width: ${PANEL.width}px; overflow: hidden; display: grid; grid-template-rows: minmax(0, 1fr); place-items: center; }
  .aurora { position: absolute; inset: 0; }
  .aurora i { position: absolute; width: 230px; height: 1100px; rotate: 24deg; opacity: 0.85; filter: blur(60px); background: linear-gradient(transparent, var(--color) 50%, transparent); }
  .aurora i:nth-of-type(1) { left: 470px; top: -420px; }
  .aurora i:nth-of-type(2) { left: 210px; top: -260px; }
  .aurora i:nth-of-type(3) { left: -80px; top: 60px; }
  .screen, .content { position: relative; overflow: hidden; }
  .screen img, .content img { position: absolute; display: block; }
  .screen, .window { box-shadow: 0 24px 70px rgb(0 0 0 / 35%); }
  .window { position: relative; padding: ${frame.paddingCssPixels}px; border-radius: ${frame.radiusCssPixels}px; background: ${frame.color}; }
  .bleeding { place-self: safe center start; margin: 60px 0 60px 60px; }
  .bleeding > img { display: block; width: 1050px; border-radius: ${frame.screenRadiusCssPixels}px; }
  .rows { width: ${PANEL.width - 96}px; color: #fff; }
  .rows header { display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 20px; font-size: 20px; color: #a1a1aa; }
  .rows header svg { width: 26px; height: 26px; }
  .rows ul { list-style: none; background: #000; border-radius: ${frame.screenRadiusCssPixels}px; }
  .rows li { display: flex; align-items: center; gap: 18px; min-height: 74px; padding: 14px 22px; font-size: 25px; line-height: 1.25; letter-spacing: -0.015em; }
  .rows li + li { border-top: 1px solid rgb(255 255 255 / 12%); }
  .rows li > svg, .rows li > img { width: 38px; height: 38px; flex-shrink: 0; object-fit: contain; color-scheme: dark; }
  .rows .fill-current { fill: currentColor; }
  .rows li b { margin-left: auto; font-weight: 400; color: #a1a1aa; }
  .inverted { filter: invert(1); }
`

export const drawShareCard = (
  card: ShareCard,
  code?: string
): string => `<!doctype html>
<meta charset="utf-8">
<style>${CARD_STYLE}</style>
<body${card.visual.kind === "title" ? ' class="title-card"' : ""}>
${card.visual.kind === "cover" ? "" : drawText(card)}
${drawVisual(card.visual, code)}`
