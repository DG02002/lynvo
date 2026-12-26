declare module "subset-font" {
  interface SubsetFontOptions {
    readonly targetFormat?: "sfnt" | "woff" | "woff2"
    readonly keepFeatures?: ReadonlyArray<string>
    readonly variationAxes?: Readonly<
      Record<string, number | { readonly min: number; readonly max: number }>
    >
  }

  const subsetFont: (
    font: Buffer,
    text: string,
    options?: SubsetFontOptions
  ) => Promise<Buffer>
  export default subsetFont
}
