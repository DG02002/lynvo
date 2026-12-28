import { MoreHorizontalIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { ComponentProps } from "react"

import { Button } from "~/components/ui/button"
import { cn } from "~/lib/utils"

export type MenuTriggerLook = "media-row" | "gallery-overlay"

const mediaRowTriggerClass =
  "size-full rounded-none text-foreground [&_svg]:size-7!"
const galleryOverlayTriggerClass = "rounded-full"

const MENU_TRIGGER_LOOKS = {
  "media-row": {
    variant: "quiet",
    size: "icon",
  },
  "gallery-overlay": {
    variant: "overlay",
    size: "icon-lg",
  },
} satisfies Record<
  MenuTriggerLook,
  Pick<ComponentProps<typeof Button>, "variant" | "size">
>

type MenuTriggerButtonProps = Omit<
  ComponentProps<typeof Button>,
  "variant" | "size"
> & {
  look: MenuTriggerLook
}

export const MenuTriggerButton = ({
  look,
  className,
  ...props
}: MenuTriggerButtonProps) => {
  const triggerLook = MENU_TRIGGER_LOOKS[look]

  return (
    <Button
      {...props}
      data-menu-trigger-look={look}
      variant={triggerLook.variant}
      size={triggerLook.size}
      className={cn(
        look === "gallery-overlay"
          ? galleryOverlayTriggerClass
          : mediaRowTriggerClass,
        className
      )}
    />
  )
}

export const RowMenuTrigger = ({
  itemLabel,
  ...props
}: { readonly itemLabel: string } & ComponentProps<typeof Button>) => (
  <MenuTriggerButton
    {...props}
    look="media-row"
    aria-label={`Open menu for ${itemLabel}`}
  >
    <HugeiconsIcon icon={MoreHorizontalIcon} />
  </MenuTriggerButton>
)
