import {
  AlertCircleIcon,
  Folder02Icon,
  PlayIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { IconSvgElement } from "@hugeicons/react"
import type { ComponentProps, ReactNode } from "react"

import { ExpandableFilename } from "~/components/expandable-filename"
import { Checkbox } from "~/components/ui/checkbox"
import { useCardMenu } from "~/hooks/use-card-menu-gesture"
import type { MenuControls } from "~/hooks/use-card-menu-gesture"
import { PRESS_TINT_CLASS } from "~/lib/constants"
import { formatItemCount } from "~/lib/format-item-count"
import { cn } from "~/lib/utils"

import { ExtractionFailure } from "./extraction-failure"
import { ExtractionStatusTitle } from "./extraction-status"
import { UNABLE_TO_LOAD_LABEL } from "./extraction-status-utils"
import type {
  ExtractionStatusInput,
  ExtractionStatusTitleSpec,
} from "./extraction-status-utils"
import { buildItemAriaLabel } from "./item-aria-label"
import {
  MEDIA_LIST_ROW_EXPANDED_TINT_CLASS,
  MEDIA_LIST_ROW_FAILED_TINT_CLASS,
  MEDIA_LIST_ROW_HOVER_TINT_CLASS,
  MEDIA_LIST_ROW_MENU_CELL_CLASS,
  MEDIA_LIST_ROW_META_CLASS,
  MEDIA_LIST_ROW_OPENED_PRESS_TINT_CLASS,
  MEDIA_LIST_ROW_OPENED_TINT_CLASS,
  MEDIA_LIST_ROW_SELECTED_TINT_CLASS,
  MEDIA_LIST_ROW_TITLE_CLASS,
  MEDIA_ROW_ICON_CLASS,
  EPISODE_ROW_CONTENT_CLASS,
  COMPACT_ROW_CONTENT_CLASS,
} from "./media-list-row-constants"
import { NewBadge } from "./new-badge"
import { RowSelectionContext, useRowSelection } from "./row-selection"

interface SaveListRowIconProps {
  readonly children: ReactNode
  readonly className?: string
}

interface MediaListRowMetaProps {
  readonly sourceName: ReactNode
  readonly size?: string
  readonly itemCount?: number
  readonly hasMoreItems?: boolean
}

export const MediaListRowMeta = ({
  sourceName,
  size,
  itemCount,
  hasMoreItems = false,
}: MediaListRowMetaProps) => (
  <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
    <span className="min-w-0 truncate">{sourceName}</span>
    {Boolean(size) && (
      <span className="flex shrink-0 items-center gap-1.5">
        <span aria-hidden="true">·</span>
        <span>{size}</span>
      </span>
    )}
    {itemCount !== undefined && (
      <span className="flex shrink-0 items-center gap-1.5">
        <span aria-hidden="true">·</span>
        <span>{formatItemCount(itemCount, hasMoreItems)}</span>
      </span>
    )}
  </span>
)

export const SaveListRowIcon = ({
  children,
  className,
}: SaveListRowIconProps) => (
  <span className={cn(MEDIA_ROW_ICON_CLASS, className)}>{children}</span>
)

export interface SaveListItemFallbackIconDescriptor {
  readonly icon: IconSvgElement
  readonly isLoading: boolean
  readonly isExtractionVisual: boolean
}

export const getSaveListItemFallbackIcon = (
  extractionStatus: ExtractionStatusInput,
  hasDirectLink: boolean
): SaveListItemFallbackIconDescriptor => {
  if (extractionStatus === "failed") {
    return {
      icon: AlertCircleIcon,
      isLoading: false,
      isExtractionVisual: true,
    }
  }

  if (extractionStatus !== "idle") {
    return { icon: Folder02Icon, isLoading: true, isExtractionVisual: true }
  }

  return {
    icon: hasDirectLink ? PlayIcon : Folder02Icon,
    isLoading: false,
    isExtractionVisual: false,
  }
}

interface SaveListItemFallbackIconProps {
  readonly descriptor: SaveListItemFallbackIconDescriptor
}

export const SaveListItemFallbackIcon = ({
  descriptor,
}: SaveListItemFallbackIconProps) => {
  const { icon, isLoading } = descriptor
  const renderedIcon = <HugeiconsIcon icon={icon} className="size-6" />

  return isLoading ? (
    <span
      aria-hidden="true"
      className="loading-skeleton-pulse inline-flex text-muted-foreground"
    >
      {renderedIcon}
    </span>
  ) : (
    renderedIcon
  )
}

export const RowMenuCell = ({ children }: { readonly children: ReactNode }) => (
  <div
    className={cn(
      "relative flex items-center justify-center max-md:pointer-events-none max-md:absolute max-md:inset-y-0 max-md:end-0 max-md:opacity-0 max-md:has-[:focus-visible]:opacity-100",
      MEDIA_LIST_ROW_MENU_CELL_CLASS
    )}
  >
    {children}
  </div>
)

interface MediaListRowTitleText {
  readonly value: string
  readonly isStruckThrough?: boolean
  readonly isEpisodeName?: boolean
}

interface MediaListRowProps {
  readonly navKey?: string
  readonly label?: string
  readonly icon: ReactNode
  readonly title: MediaListRowTitleText
  readonly titleExtractionStatus?: ExtractionStatusTitleSpec
  readonly meta?: ReactNode
  readonly isNew?: boolean
  readonly renderMenu?: (menu: MenuControls) => ReactNode
  readonly onActivate: () => void
  readonly preloadHandlers?: Pick<
    ComponentProps<"button">,
    "onPointerEnter" | "onFocus"
  >
  readonly isOpened?: boolean
  readonly isExpanded?: boolean
  readonly wrapperClassName?: string
  readonly buttonClassName?: string
  readonly contentClassName?: string
  readonly buttonDataAttributes?: Readonly<Record<string, string | undefined>>
  readonly shouldStackIconOnMobile?: boolean
}

const getRowState = (selected: boolean, opened: boolean, state: string) => {
  if (selected) {
    return "selected"
  }
  if (state === "failed" || state === "expanded") {
    return state
  }
  return opened ? "opened" : "idle"
}
export const MediaListRow = ({
  navKey,
  label,
  icon,
  title,
  titleExtractionStatus,
  meta,
  isNew: isUnopened = false,
  renderMenu,
  onActivate,
  preloadHandlers,
  isOpened = false,
  isExpanded = false,
  wrapperClassName,
  buttonClassName,
  contentClassName,
  buttonDataAttributes,
  shouldStackIconOnMobile = false,
}: MediaListRowProps) => {
  const isNew = isUnopened && titleExtractionStatus?.status !== "failed"
  const selection = useRowSelection()
  const isSelecting =
    navKey !== undefined && selection?.selectedKeys !== undefined
  const isSelected = isSelecting && selection.selectedKeys?.has(navKey)
  const status = titleExtractionStatus?.status ?? "idle"
  const { menu, menuGestureHandlers, consumeLongPress } = useCardMenu(
    renderMenu !== undefined &&
      !isSelecting &&
      (status === "idle" || status === "failed")
  )
  const checkbox = isSelecting && (
    <Checkbox checked={isSelected} readOnly tabIndex={-1} aria-hidden="true" />
  )
  const handleClick = () => {
    if (isSelecting) {
      selection.toggle(navKey)
    } else if (!consumeLongPress()) {
      onActivate()
    }
  }
  return (
    <div
      className={cn(
        "group relative flex w-full items-stretch border-b select-none last:border-b-0",
        shouldStackIconOnMobile && "flex-col md:flex-row",
        wrapperClassName,
        menu.isOpen && "bg-muted"
      )}
      data-media-list-row
      data-row-state={getRowState(
        isSelected,
        isOpened,
        buttonDataAttributes?.["data-resolution-state"] ?? status
      )}
      {...buttonDataAttributes}
    >
      <button
        type="button"
        data-nav-key={navKey}
        aria-label={
          isSelecting
            ? label
            : buildItemAriaLabel({
                label,
                isOpened,
                isNew,
              })
        }
        role={isSelecting ? "checkbox" : undefined}
        aria-checked={isSelecting ? isSelected : undefined}
        className={cn(
          "absolute inset-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          MEDIA_LIST_ROW_HOVER_TINT_CLASS,
          isOpened && MEDIA_LIST_ROW_OPENED_TINT_CLASS,
          isOpened ? MEDIA_LIST_ROW_OPENED_PRESS_TINT_CLASS : PRESS_TINT_CLASS,
          buttonClassName,
          isExpanded && MEDIA_LIST_ROW_EXPANDED_TINT_CLASS,
          status === "failed" && MEDIA_LIST_ROW_FAILED_TINT_CLASS,
          isSelected && MEDIA_LIST_ROW_SELECTED_TINT_CLASS
        )}
        onClick={handleClick}
        {...menuGestureHandlers}
        {...preloadHandlers}
      />
      <div
        className={cn(
          "pointer-events-none relative flex min-h-24 flex-1",
          shouldStackIconOnMobile
            ? EPISODE_ROW_CONTENT_CLASS
            : cn(COMPACT_ROW_CONTENT_CLASS, isSelecting && "pe-0 md:pe-4"),
          contentClassName
        )}
      >
        {icon}
        <span
          className={cn(
            "flex min-w-0 flex-1",
            shouldStackIconOnMobile
              ? cn(
                  "md:items-center",
                  title.isEpisodeName ? "items-center" : "items-start"
                )
              : "items-center"
          )}
        >
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <ExtractionStatusTitle
              status={titleExtractionStatus?.status ?? "idle"}
              fallbackLabel={titleExtractionStatus?.fallbackLabel}
              titleClassName={MEDIA_LIST_ROW_TITLE_CLASS}
            >
              <ExpandableFilename
                value={title.value}
                className={MEDIA_LIST_ROW_TITLE_CLASS}
                textClassName={
                  title.isStruckThrough ? "line-through" : undefined
                }
                isInsideActivationOverlay
              />
            </ExtractionStatusTitle>
            {titleExtractionStatus?.status === "failed" ? (
              <ExtractionFailure
                message={
                  titleExtractionStatus.fallbackLabel ?? UNABLE_TO_LOAD_LABEL
                }
              />
            ) : (
              (meta || isNew) && (
                <span className="flex min-w-0 items-center gap-2">
                  <span className={MEDIA_LIST_ROW_META_CLASS}>{meta}</span>
                  {isNew && !title.isEpisodeName && (
                    <NewBadge placement="details" />
                  )}
                </span>
              )
            )}
          </span>
          {isNew && title.isEpisodeName && (
            <NewBadge placement="row-end" isSmallScreenOnly />
          )}
          {isNew && <NewBadge placement="row-end" />}
          {shouldStackIconOnMobile && isSelecting && (
            <span
              className={cn(
                "-me-4 flex items-center justify-center self-stretch md:hidden",
                MEDIA_LIST_ROW_MENU_CELL_CLASS
              )}
            >
              {checkbox}
            </span>
          )}
        </span>
      </div>
      {isSelecting && (
        <div
          className={cn(
            "pointer-events-none relative items-center justify-center",
            shouldStackIconOnMobile ? "hidden md:flex" : "flex",
            MEDIA_LIST_ROW_MENU_CELL_CLASS
          )}
        >
          {checkbox}
        </div>
      )}
      {renderMenu && !isSelecting && (
        <RowSelectionContext
          value={
            selection && navKey !== undefined
              ? { ...selection, start: () => selection.start(navKey) }
              : null
          }
        >
          <RowMenuCell>{renderMenu(menu)}</RowMenuCell>
        </RowSelectionContext>
      )}
    </div>
  )
}
