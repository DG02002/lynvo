import { getAvifWidths } from "~/lib/avif"

export type ImageUrls = Readonly<Record<string, string>>

export const SCREENSHOT_WIDTH = 2940
export const SCREENSHOT_HEIGHT = 1654

export const buildAvifSrcSet = (
  copies: ImageUrls,
  screenshotPath: string
): string =>
  getAvifWidths(SCREENSHOT_WIDTH)
    .map((width) => {
      const copy = copies[screenshotPath.replace(/\.webp$/, `-${width}.avif`)]
      if (!copy) {
        throw new Error(`Run "pnpm images:avif" to encode ${screenshotPath}.`)
      }
      return `${copy} ${width}w`
    })
    .join(", ")
