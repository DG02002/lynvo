const REDUCED_WIDTHS = [828, 1280, 1920] as const
const SMALLEST_RESIZED_SOURCE = 1200

export const getAvifWidths = (sourceWidth: number): ReadonlyArray<number> =>
  sourceWidth < SMALLEST_RESIZED_SOURCE
    ? [sourceWidth]
    : [...REDUCED_WIDTHS.filter((width) => width < sourceWidth), sourceWidth]

export const getAvifSrcSet = (stem: string, sourceWidth: number): string =>
  getAvifWidths(sourceWidth)
    .map((width) => `${stem}-${width}.avif ${width}w`)
    .join(", ")
