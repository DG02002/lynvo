import { AlertCircleIcon, Folder02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { memo, useRef } from "react"

import { openLinkDialog } from "~/components/links/link-dialogs"
import { LinkItemMenu } from "~/components/links/link-item-menu"
import { Button } from "~/components/ui/button"
import { useFirstScreen } from "~/features/links/first-screen"
import { linkCopy } from "~/features/links/link-copy"
import { useLinkFailure } from "~/features/links/link-failures"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { getLinkFileCount } from "~/features/links/link-metadata-accessors"
import {
  getArtworkTitle,
  useMediaArtworkLookup,
} from "~/features/links/media-artwork"
import type { GalleryGroup } from "~/features/links/media-artwork"
import {
  hasExpiry,
  getSavedLinkInteractionState,
} from "~/features/links/saved-link-interaction"
import { TmdbImage } from "~/features/links/tmdb-image"
import type { ExtractedLink, LinkListItem } from "~/features/links/types"
import {
  useExtractingKeys,
  useIsHighlighted,
} from "~/features/links/use-link-actions"
import { useCardMenu } from "~/hooks/use-card-menu-gesture"
import { useSpatialNavigation } from "~/hooks/use-spatial-navigation"
import { prefersLessData } from "~/lib/prefers-less-data"
import { useReducedVisualEffects } from "~/lib/settings/reduced-visual-effects-preference"
import { useIsTvBroAndroidTv } from "~/lib/use-client-profile"
import { useCurrentTimeMs } from "~/lib/use-coarse-time-bucket"
import { cn } from "~/lib/utils"

import { ChunkedItems } from "./chunked-items"
import { ExtractionFailure } from "./extraction-failure"
import { ExtractionStatusTitle } from "./extraction-status"
import {
  getExtractionStatusLabel,
  getExtractionStatusInput,
  getExtractionStatusInputForState,
  getExtractionStatusTitleSpec,
  getItemExtractionState,
  isPendingExtractionState,
} from "./extraction-status-utils"
import type {
  LinkExtractionState,
  ExtractionStatusTitleSpec,
} from "./extraction-status-utils"
import {
  GalleryCardArtworkFrame,
  GalleryCardArtworkGloss,
} from "./gallery-card-artwork-frame"
import { GalleryGroupMenu } from "./gallery-group-menu"
import { createGalleryGroupArtworkSetter } from "./gallery-group-menu-trigger"
import { getGroupPreloadHandlers, getGroupSavedArtwork } from "./group-preload"
import { getGallerySaveItemAriaLabel } from "./item-aria-label"
import { PlayableExpiryBadge } from "./playable-expiry-badge"
import { SaveDateGroupSection } from "./save-date-group-heading"
import {
  GALLERY_CARD_RADIUS_CLASS,
  GALLERY_GRID_CLASS,
  GALLERY_IMAGE_SIZES,
  LIBRARY_VIEW_KEY,
} from "./save-list-layout-constants"
import { useSaveListSession } from "./save-list-session"
import {
  SaveListCardSkeleton,
  SaveListEmptyState,
  SaveListLoadingState,
} from "./save-list-state"

const PRIORITY_CARD_COUNT = 12

interface GallerySaveItemProps {
  readonly group: GalleryGroup
  readonly actions: LinkItemActions
  readonly isPriority: boolean
  readonly currentTimeMs: number
  readonly onOpenItem: (itemUrl: string) => void
  readonly onOpenGroup: (groupKey: string) => void
}

interface GallerySaveItemArtworkProps {
  readonly displayTitle: string
  readonly imagePath: string | undefined
  readonly imageType: "poster" | "still"
  readonly isArtworkPending: boolean
  readonly isExtractionVisual: boolean
  readonly isExtractionFailed: boolean
  readonly isFolderContainer: boolean
  readonly isPriority: boolean
  readonly failureMessage: string
  readonly onRetry: () => void
  readonly onChooseArtwork?: () => void
}

const GallerySaveItemArtwork = ({
  displayTitle,
  imagePath,
  imageType,
  isArtworkPending,
  isExtractionVisual,
  isExtractionFailed,
  isFolderContainer,
  isPriority,
  failureMessage,
  onRetry,
  onChooseArtwork,
}: GallerySaveItemArtworkProps) => {
  const isTv = useIsTvBroAndroidTv()
  if (isExtractionVisual) {
    if (!isExtractionFailed) {
      return (
        <SaveListCardSkeleton label={`Loading links for ${displayTitle}…`} />
      )
    }

    return (
      <div className="flex size-full flex-col items-center justify-center gap-3 bg-muted p-4">
        <HugeiconsIcon
          icon={AlertCircleIcon}
          aria-hidden="true"
          className="size-8 text-muted-foreground"
        />
        <ExtractionFailure
          message={failureMessage}
          onRetry={onRetry}
          className="flex-col text-center"
        />
      </div>
    )
  }

  if (imagePath || isArtworkPending) {
    return (
      <TmdbImage
        path={imagePath}
        pendingLabel={`Loading artwork for ${displayTitle}…`}
        imageType={imageType}
        sizes={GALLERY_IMAGE_SIZES}
        isPriority={isPriority}
        alt={`Artwork for ${displayTitle}`}
        width={342}
        height={513}
      />
    )
  }

  if (isFolderContainer) {
    return (
      <div className="flex size-full items-center justify-center bg-muted">
        <HugeiconsIcon
          icon={Folder02Icon}
          aria-hidden="true"
          className="size-16 text-muted-foreground"
        />
      </div>
    )
  }

  return (
    <div className="flex size-full flex-col items-center justify-center gap-3 bg-muted p-4 text-center text-sm text-muted-foreground">
      <span>No poster found</span>
      {!isTv && onChooseArtwork ? (
        <Button
          data-nav-skip
          type="button"
          variant="outline"
          size="sm"
          className="relative z-10 text-foreground"
          onClick={(event) => {
            event.stopPropagation()
            onChooseArtwork()
          }}
        >
          {linkCopy.actions.changeArtwork}
        </Button>
      ) : null}
    </div>
  )
}

interface GallerySingleItemState {
  readonly item: LinkListItem | undefined
  readonly isSingleItem: boolean
  readonly directLink: ExtractedLink | undefined
  readonly extractionState: LinkExtractionState
  readonly isExtracting: boolean
  readonly isExtractionVisual: boolean
  readonly isFolderContainer: boolean
  readonly statusSpec: ExtractionStatusTitleSpec
}

const getGallerySingleItemState = (
  group: GalleryGroup,
  extractingItems: ReadonlySet<string>,
  currentTimeMs: number
): GallerySingleItemState => {
  const [item] = group.items
  const isSingleItem = group.items.length === 1 && item !== undefined
  const interactionState = isSingleItem
    ? getSavedLinkInteractionState(item, currentTimeMs)
    : undefined
  const directLink = interactionState?.directLink
  const isExtracting =
    isSingleItem && item ? extractingItems.has(item.url) : false
  const getMemberExtractionState = (member: LinkListItem) =>
    getItemExtractionState(member, extractingItems.has(member.url))
  const pendingMember = group.items.find((member) =>
    isPendingExtractionState(getMemberExtractionState(member))
  )
  const failedMember = group.items.find(
    (member) => getMemberExtractionState(member) === "failed"
  )
  let extractionState: LinkExtractionState = "complete"
  if (pendingMember) {
    extractionState = getMemberExtractionState(pendingMember)
  } else if (failedMember) {
    extractionState = "failed"
  }
  const statusSpec: ExtractionStatusTitleSpec = isSingleItem
    ? getExtractionStatusTitleSpec(item, isExtracting)
    : {
        status: getExtractionStatusInputForState(extractionState),
        fallbackLabel: pendingMember
          ? getExtractionStatusLabel(
              extractionState,
              pendingMember.extractionStatus?.error
            )
          : undefined,
      }
  return {
    item,
    isSingleItem,
    directLink,
    extractionState,
    isExtracting,
    isExtractionVisual:
      getExtractionStatusInput(
        isSingleItem ? item : undefined,
        isExtracting
      ) !== "idle",
    isFolderContainer:
      isSingleItem &&
      item !== undefined &&
      directLink === undefined &&
      getLinkFileCount(item) > 0,
    statusSpec,
  }
}

const GallerySaveItem = memo(
  ({
    group,
    actions,

    isPriority,
    currentTimeMs,
    onOpenItem,
    onOpenGroup,
  }: GallerySaveItemProps) => {
    const extractingItems = useExtractingKeys(
      group.items.map((item) => item.url)
    )
    const isHighlighted = useIsHighlighted(group.items.map((item) => item.id))
    const {
      item,
      isSingleItem,
      directLink,
      extractionState,
      isExtracting,
      isExtractionVisual,
      isFolderContainer,
      statusSpec,
    } = getGallerySingleItemState(group, extractingItems, currentTimeMs)
    const {
      artwork,
      imagePath,
      imageType,
      isPending: isArtworkPending,
    } = useMediaArtworkLookup(group.artworkRequest, getGroupSavedArtwork(group))
    const openHandlers = getGroupPreloadHandlers(group, {
      actions,
      imagePath,
      imageType,
    })
    const cardTitle = getArtworkTitle(group.displayTitle, artwork, group.show)
    const failure = useLinkFailure(isSingleItem ? item?.url : undefined)
    const isExtractionFailed = extractionState === "failed"
    const canOpenMenu = !isExtractionVisual || isExtractionFailed
    const { menu, menuGestureHandlers, consumeLongPress } =
      useCardMenu(canOpenMenu)

    const handleActivate = () => {
      if (consumeLongPress()) {
        return
      }
      if (isExtractionVisual && isExtractionFailed) {
        menu.setOpen(true)
        return
      }
      if (!isSingleItem || directLink) {
        onOpenGroup(group.key)
        return
      }
      if (!item || isExtractionVisual) {
        return
      }
      actions.markOpened(item.url, item.url)
      onOpenItem(item.url)
    }
    const activationLabel = getGallerySaveItemAriaLabel({
      groupTitle: cardTitle,
      isExtractionVisual,
      didExtractionFail: isExtractionFailed,
      isSingleItem,
      itemTitle: item ? cardTitle : undefined,
      hasDirectLink: directLink !== undefined,
    })

    return (
      <article
        data-testid="gallery-save-item"
        data-highlighted={isHighlighted ? true : undefined}
        data-preview-title={
          !group.items.some(hasExpiry) && !isArtworkPending
            ? cardTitle
            : undefined
        }
        data-extraction-state={extractionState}
        className="group relative w-full"
      >
        {isExtractionVisual && !isExtractionFailed ? null : (
          <button
            type="button"
            data-nav-key={group.key}
            onClick={handleActivate}
            {...menuGestureHandlers}
            {...openHandlers}
            className={cn(
              GALLERY_CARD_RADIUS_CLASS,
              "absolute inset-0 z-1 cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            )}
            aria-label={activationLabel}
          />
        )}
        <GalleryCardArtworkFrame>
          <GallerySaveItemArtwork
            displayTitle={cardTitle}
            imagePath={imagePath}
            imageType={imageType}
            isArtworkPending={isArtworkPending}
            isExtractionVisual={isExtractionVisual}
            isExtractionFailed={isExtractionFailed}
            isFolderContainer={isFolderContainer}
            isPriority={isPriority}
            failureMessage={getExtractionStatusLabel(
              "failed",
              item?.extractionStatus?.error
            )}
            onRetry={() => {
              if (item) {
                actions.retry(item.url)
              }
            }}
            onChooseArtwork={
              item && actions.setArtwork
                ? () =>
                    openLinkDialog({
                      kind: "artwork",
                      item,
                      setArtwork: createGalleryGroupArtworkSetter(
                        group,
                        actions.setArtwork
                      ),
                    })
                : undefined
            }
          />
          <GalleryCardArtworkGloss />
          {canOpenMenu && (
            <div
              data-nav-skip
              className="pointer-events-none absolute z-10 opacity-0 transition-opacity duration-150 has-[:focus-visible]:opacity-100 focus-within:pointer-events-auto motion-reduce:transition-none [&_svg]:size-7! right-4 bottom-4"
            >
              {isSingleItem && item ? (
                <LinkItemMenu
                  item={item}
                  actions={actions}
                  playableLink={directLink}
                  showRemove
                  isRefreshing={isExtracting}
                  triggerLook="gallery-overlay"
                  menu={menu}
                />
              ) : (
                <GalleryGroupMenu
                  group={group}
                  actions={actions}
                  triggerLook="gallery-overlay"
                  menu={menu}
                />
              )}
            </div>
          )}
        </GalleryCardArtworkFrame>
        <div className="pointer-events-none px-1 pt-3 text-center">
          <ExtractionStatusTitle
            {...statusSpec}
            titleClassName="font-heading text-base font-normal"
          >
            <div className="min-h-12">
              <h3
                title={cardTitle}
                className="font-heading text-base font-normal break-words line-clamp-2"
              >
                {cardTitle}
              </h3>
              {failure && !isExtractionFailed && (
                <ExtractionFailure
                  message={failure.message}
                  className="mt-1 justify-center"
                />
              )}
              {isSingleItem && directLink?.expiry !== undefined && (
                <span className="mt-1 flex justify-center text-xs text-muted-foreground">
                  <PlayableExpiryBadge expiresAt={directLink.expiry} />
                </span>
              )}
            </div>
          </ExtractionStatusTitle>
        </div>
      </article>
    )
  }
)

interface GallerySaveGridProps {
  readonly groups: ReadonlyArray<GalleryGroup>
  readonly currentTimeMs?: number
  readonly onOpenItem: (itemUrl: string) => void
  readonly onOpenGroup: (groupKey: string) => void
}

export const GallerySaveGrid = ({
  groups,
  currentTimeMs: currentTimeMsInput,
  onOpenItem,
  onOpenGroup,
}: GallerySaveGridProps) => {
  const { actions, isLoading } = useSaveListSession()
  const currentTimeMs = useCurrentTimeMs(
    currentTimeMsInput,
    groups.some((group) => group.items.some(hasExpiry))
  )
  const priorityLimit = useReducedVisualEffects() ? 6 : PRIORITY_CARD_COUNT
  const priorityCount = prefersLessData() ? 2 : priorityLimit
  const gridRef = useRef<HTMLDivElement>(null)
  useFirstScreen(groups, "gallery")
  useSpatialNavigation({
    containerRef: gridRef,
    viewKey: LIBRARY_VIEW_KEY,
    isReady: !isLoading && groups.length > 0,
  })
  if (isLoading) {
    return (
      <SaveListLoadingState label="Loading saved links…" variant="gallery" />
    )
  }
  if (groups.length === 0) {
    return <SaveListEmptyState />
  }

  return (
    <SaveDateGroupSection label="Recent">
      <div ref={gridRef} data-nav-grid>
        <ChunkedItems
          items={groups}
          viewKey={LIBRARY_VIEW_KEY}
          className="gap-y-8"
          chunkClassName={GALLERY_GRID_CLASS}
          getKey={(group) => group.key}
          renderItem={(group, index) => (
            <GallerySaveItem
              key={group.key}
              group={group}
              actions={actions}
              isPriority={index < priorityCount}
              currentTimeMs={currentTimeMs}
              onOpenItem={onOpenItem}
              onOpenGroup={onOpenGroup}
            />
          )}
        />
      </div>
    </SaveDateGroupSection>
  )
}

GallerySaveItem.displayName = "GallerySaveItem"
