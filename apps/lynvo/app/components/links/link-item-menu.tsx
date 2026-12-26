import { MoreHorizontalIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { lazy } from "react"
import type { ComponentProps } from "react"

import { LazyMenu } from "~/components/lazy-menu"
import { MenuTriggerButton } from "~/components/menu-trigger-button"
import type { MenuTriggerLook } from "~/components/menu-trigger-button"
import { Spinner } from "~/components/spinner"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"

const loadDropdown = () => import("./link-item-dropdown")
const LinkItemDropdown = lazy(loadDropdown)

const MENU_LABEL_MAX_LENGTH = 80

const getMenuItemLabel = ({ title, url }: LinkViewItem): string => {
  if (title) {
    return title
  }
  return url.length > MENU_LABEL_MAX_LENGTH
    ? `${url.slice(0, MENU_LABEL_MAX_LENGTH - 1)}…`
    : url
}

export interface LinkItemMenuProps {
  readonly item: LinkViewItem
  readonly actions: LinkItemActions
  readonly showRemove?: boolean
  readonly onRemoved?: () => void
  readonly playableLink?: ExtractedLink
  readonly isRefreshing?: boolean
  readonly triggerLook: MenuTriggerLook
  readonly menuOpen?: boolean
  readonly onMenuOpenChange?: (open: boolean) => void
  readonly onMenuOpenChangeComplete?: (open: boolean) => void
  readonly menuAlign?: "start" | "end"
  readonly showChangeArtwork?: boolean
}

type LinkItemMenuTriggerProps = Pick<
  LinkItemMenuProps,
  "item" | "isRefreshing" | "triggerLook"
> &
  Omit<ComponentProps<typeof MenuTriggerButton>, "look">

export const LinkItemMenuTrigger = ({
  item,
  isRefreshing = false,
  triggerLook,
  ...props
}: LinkItemMenuTriggerProps) => {
  const itemLabel = getMenuItemLabel(item)
  const label = isRefreshing
    ? `Refreshing ${itemLabel}…`
    : `Open menu for ${itemLabel}`
  return (
    <MenuTriggerButton
      {...props}
      look={triggerLook}
      disabled={isRefreshing}
      aria-label={label}
      className="shrink-0"
    >
      {isRefreshing ? (
        <Spinner aria-hidden="true" />
      ) : (
        <HugeiconsIcon icon={MoreHorizontalIcon} />
      )}
    </MenuTriggerButton>
  )
}

export const LinkItemMenu = (props: LinkItemMenuProps) => {
  const { item, isRefreshing, triggerLook, menuOpen, onMenuOpenChange } = props
  return (
    <LazyMenu
      isOpen={menuOpen}
      onOpen={() => onMenuOpenChange?.(true)}
      preload={loadDropdown}
      renderTrigger={(triggerProps) => (
        <LinkItemMenuTrigger
          {...triggerProps}
          item={item}
          isRefreshing={isRefreshing}
          triggerLook={triggerLook}
        />
      )}
    >
      <LinkItemDropdown {...props} defaultOpen={menuOpen === undefined} />
    </LazyMenu>
  )
}
