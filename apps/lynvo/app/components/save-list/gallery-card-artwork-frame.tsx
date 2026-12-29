import type { ComponentProps } from "react"

import { useReducedVisualEffects } from "~/lib/settings/reduced-visual-effects-preference"
import { cn } from "~/lib/utils"

import { SAVE_LIST_FEEDBACK_RING_CLASSES } from "./save-list-feedback-ring-classes"
import { GALLERY_CARD_RADIUS_CLASS } from "./save-list-layout-constants"

type GalleryCardArtworkFrameProps = ComponentProps<"div">

export const GalleryCardArtworkFrame = ({
  className,
  children,
  ...props
}: GalleryCardArtworkFrameProps) => (
  <div
    {...props}
    className={cn(
      GALLERY_CARD_RADIUS_CLASS,
      "relative aspect-2/3 overflow-hidden border border-foreground/15 bg-muted shadow-depth-m transition-colors duration-150 motion-reduce:transition-none",
      "group-has-[:focus-visible]:border-foreground/25",
      SAVE_LIST_FEEDBACK_RING_CLASSES.gallery.highlighted,
      SAVE_LIST_FEEDBACK_RING_CLASSES.gallery.failed,
      className
    )}
  >
    {children}
  </div>
)

export const GalleryCardArtworkGloss = () =>
  useReducedVisualEffects() ? null : (
    <div className="pointer-events-none absolute inset-0 shadow-depth-gloss" />
  )
