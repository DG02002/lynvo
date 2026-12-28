import type { ComponentPropsWithRef } from "react"

export interface AvifPictureProps extends ComponentPropsWithRef<"img"> {
  readonly avifSrcSet: string | undefined
}

export const AvifPicture = ({
  avifSrcSet,
  sizes,
  alt,
  ...props
}: AvifPictureProps) => (
  <picture className="contents">
    {avifSrcSet && (
      <source type="image/avif" srcSet={avifSrcSet} sizes={sizes} />
    )}
    <img alt={alt} sizes={sizes} {...props} />
  </picture>
)
