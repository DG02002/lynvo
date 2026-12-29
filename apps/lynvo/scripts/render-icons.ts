import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { LibrariesIcon, ModernTvIcon } from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"
import sharp from "sharp"

const PUBLIC_DIRECTORY = path.resolve(import.meta.dirname, "../public")
const TILE_COLOR = "#000000"
const MARK_COLOR = "#000000"
const VIEW_BOX = 24
const FAVICON_SIZES = [16, 32, 48]
const FAVICON_SCALE = 24 / 18

interface IconShape {
  readonly mark: string
  readonly scale: number
  readonly tile?: "rounded" | "full"
  readonly color?: string
}

const readMark = async (): Promise<string> => {
  const source = await readFile(
    path.join(PUBLIC_DIRECTORY, "favicon.svg"),
    "utf8"
  )
  const outline = /<path d="([^"]+)"/.exec(source)?.[1]
  if (!outline) {
    throw new Error("favicon.svg has no path to draw.")
  }
  return `<path d="${outline}" />`
}

const toAttributeName = (name: string): string =>
  name.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)

const drawLineIcon = (icon: IconSvgElement): string => {
  const shapes = icon.map(([tag, { key: _key, ...attributes }]) => {
    const serialized = Object.entries(attributes)
      .map(
        ([name, value]) =>
          `${toAttributeName(name)}="${String(value).replace("currentColor", "#ffffff")}"`
      )
      .join(" ")
    return `<${tag} ${serialized} />`
  })
  return `<g fill="none">${shapes.join("")}</g>`
}

const drawTile = (tile: IconShape["tile"]): string => {
  if (!tile) {
    return ""
  }
  const radius = tile === "rounded" ? VIEW_BOX * 0.22 : 0
  return `<rect width="${VIEW_BOX}" height="${VIEW_BOX}" rx="${radius}" fill="${TILE_COLOR}" />`
}

const renderIcon = async (
  { mark, scale, tile, color = "#ffffff" }: IconShape,
  size: number
): Promise<Buffer> => {
  const offset = (VIEW_BOX * (1 - scale)) / 2
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${VIEW_BOX} ${VIEW_BOX}">
    ${drawTile(tile)}
    <g transform="translate(${offset} ${offset}) scale(${scale})" fill="${color}">${mark}</g>
  </svg>`
  const image = sharp(Buffer.from(drawing))
  return await (tile === "full" ? image.removeAlpha() : image)
    .png({ compressionLevel: 9, effort: 10 })
    .toBuffer()
}

const packFavicon = (images: ReadonlyArray<Buffer>): Buffer => {
  const HEADER_SIZE = 6
  const ENTRY_SIZE = 16
  const header = Buffer.alloc(HEADER_SIZE + ENTRY_SIZE * images.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = header.length
  for (const [index, image] of images.entries()) {
    const entry = HEADER_SIZE + ENTRY_SIZE * index
    const size = FAVICON_SIZES[index] ?? 0
    header.writeUInt8(size, entry)
    header.writeUInt8(size, entry + 1)
    header.writeUInt16LE(1, entry + 4)
    header.writeUInt16LE(32, entry + 6)
    header.writeUInt32LE(image.length, entry + 8)
    header.writeUInt32LE(offset, entry + 12)
    offset += image.length
  }
  return Buffer.concat([header, ...images])
}

const mark = await readMark()
const appIcon: IconShape = { mark, scale: 0.82, tile: "rounded" }
const icons: ReadonlyArray<readonly [string, IconShape, number]> = [
  ["brand/logo-180x180", { mark, scale: 0.8, tile: "full" }, 180],
  ["brand/logo-192x192", appIcon, 192],
  ["brand/logo-512x512", appIcon, 512],
  ["brand/logo-maskable-192x192", { mark, scale: 0.7, tile: "full" }, 192],
  ["brand/logo-maskable-512x512", { mark, scale: 0.7, tile: "full" }, 512],
  ["brand/logo-monochrome-512x512", { mark, scale: 0.7 }, 512],
  [
    "shortcuts/library-192x192",
    { mark: drawLineIcon(LibrariesIcon), scale: 0.56, tile: "rounded" },
    192,
  ],
  [
    "shortcuts/tv-192x192",
    { mark: drawLineIcon(ModernTvIcon), scale: 0.56, tile: "rounded" },
    192,
  ],
]

await mkdir(path.join(PUBLIC_DIRECTORY, "icons/shortcuts"), { recursive: true })
await Promise.all([
  ...icons.map(async ([name, shape, size]) =>
    writeFile(
      path.join(PUBLIC_DIRECTORY, `icons/${name}.png`),
      await renderIcon(shape, size)
    )
  ),
  Promise.all(
    FAVICON_SIZES.map((size) =>
      renderIcon({ mark, scale: FAVICON_SCALE, color: MARK_COLOR }, size)
    )
  ).then((images) =>
    writeFile(path.join(PUBLIC_DIRECTORY, "favicon.ico"), packFavicon(images))
  ),
])

const directory = path.join(PUBLIC_DIRECTORY, "images/install")
await mkdir(directory, { recursive: true })
await Promise.all(
  (
    [
      ["library-phone", "home-hero-app-phone-960"],
      ["gallery-phone", "library-view-gallery-phone-960"],
      ["library-wide", "home-hero-app-1600"],
    ] as const
  ).map(async ([name, source]) => {
    const image = sharp(
      path.join(PUBLIC_DIRECTORY, "images/homepage", source + ".webp")
    )
    if (name === "gallery-phone") {
      image.extract({ top: 0, left: 0, width: 960, height: 1857 })
    }
    await image
      .jpeg({ quality: 88 })
      .toFile(path.join(directory, name + ".jpg"))
  })
)
