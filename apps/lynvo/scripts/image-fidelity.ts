import sharp from "sharp"
import type { Sharp } from "sharp"

const BLOCK_SIZE = 8
const BLOCK_STEP = 4
const BLOCK_PIXELS = BLOCK_SIZE * BLOCK_SIZE
const LUMINANCE_CONSTANT = (0.01 * 255) ** 2
const CONTRAST_CONSTANT = (0.03 * 255) ** 2
const WORST_SHARE = 0.01

interface Channel {
  readonly pixels: Uint8Array
  readonly width: number
  readonly height: number
}

const readChannels = async (
  image: Sharp
): Promise<{ readonly channels: ReadonlyArray<Channel> }> => {
  const { data, info } = await image
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = info
  const luma = new Uint8Array(width * height)
  const blue = new Uint8Array(width * height)
  const red = new Uint8Array(width * height)
  for (let index = 0; index < luma.length; index += 1) {
    const r = data[index * 3] ?? 0
    const g = data[index * 3 + 1] ?? 0
    const b = data[index * 3 + 2] ?? 0
    const y = 0.299 * r + 0.587 * g + 0.114 * b
    luma[index] = Math.round(y)
    blue[index] = Math.round(128 + 0.564 * (b - y))
    red[index] = Math.round(128 + 0.713 * (r - y))
  }
  return {
    channels: [luma, blue, red].map((pixels) => ({ pixels, width, height })),
  }
}

interface BlockSums {
  readonly sumA: number
  readonly sumB: number
  readonly squareA: number
  readonly squareB: number
  readonly product: number
}

const compareStatistics = (sums: BlockSums): number => {
  const meanA = sums.sumA / BLOCK_PIXELS
  const meanB = sums.sumB / BLOCK_PIXELS
  const varianceA = sums.squareA / BLOCK_PIXELS - meanA * meanA
  const varianceB = sums.squareB / BLOCK_PIXELS - meanB * meanB
  const covariance = sums.product / BLOCK_PIXELS - meanA * meanB
  return (
    ((2 * meanA * meanB + LUMINANCE_CONSTANT) *
      (2 * covariance + CONTRAST_CONSTANT)) /
    ((meanA * meanA + meanB * meanB + LUMINANCE_CONSTANT) *
      (varianceA + varianceB + CONTRAST_CONSTANT))
  )
}

const measureBlock = (
  original: Channel,
  copy: Channel,
  start: number
): number => {
  let sumA = 0
  let sumB = 0
  let squareA = 0
  let squareB = 0
  let product = 0
  for (let row = 0; row < BLOCK_SIZE; row += 1) {
    const offset = start + row * original.width
    for (let index = offset; index < offset + BLOCK_SIZE; index += 1) {
      const a = original.pixels[index] ?? 0
      const b = copy.pixels[index] ?? 0
      sumA += a
      sumB += b
      squareA += a * a
      squareB += b * b
      product += a * b
    }
  }
  return compareStatistics({ sumA, sumB, squareA, squareB, product })
}

const measureWorstBlocks = (original: Channel, copy: Channel): number => {
  const scores: Array<number> = []
  const { width, height } = original
  for (let top = 0; top + BLOCK_SIZE <= height; top += BLOCK_STEP) {
    for (let left = 0; left + BLOCK_SIZE <= width; left += BLOCK_STEP) {
      scores.push(measureBlock(original, copy, top * width + left))
    }
  }
  const sorted = Float64Array.from(scores)
  sorted.sort()
  const worst = sorted.subarray(0, Math.ceil(sorted.length * WORST_SHARE))
  return worst.reduce((sum, score) => sum + score, 0) / worst.length
}

export const createFidelityMeter = async (original: Sharp) => {
  const reference = await readChannels(original)
  return async (copy: Buffer): Promise<number> => {
    const candidate = await readChannels(sharp(copy))
    const scores = reference.channels.map((channel, index) => {
      const counterpart = candidate.channels[index]
      return counterpart ? measureWorstBlocks(channel, counterpart) : 0
    })
    return Math.min(...scores)
  }
}
