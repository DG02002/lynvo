import {
  AlertCircleIcon,
  Bug01Icon,
  Delete02Icon,
  Folder02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRef } from "react"

import { openLinkDialog } from "~/components/links/link-dialogs"
import { LinkItemMenu } from "~/components/links/link-item-menu"
import { Button } from "~/components/ui/button"
import { linkCopy } from "~/features/links/link-copy"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { getLinkViewItemExtractedLinks } from "~/features/links/link-metadata-accessors"
import { useMediaArtworkLookup } from "~/features/links/media-artwork"
import type { GalleryGroup } from "~/features/links/media-artwork"
import { getSavedLinkInteractionState } from "~/features/links/saved-link-interaction"
import { TmdbImage } from "~/features/links/tmdb-image"
import type { ExtractedLink, LinkListItem } from "~/features/links/types"
import { useShouldAutoSaveAllLinks } from "~/features/site/settings/auto-save-links-preference"
import { useCardMenu } from "~/hooks/use-card-menu-gesture"
import { useSpatialNavigation } from "~/hooks/use-spatial-navigation"
import type { CSSVariableStyle } from "~/lib/style"
import { useCurrentTimeMs } from "~/lib/use-coarse-time-bucket"
import { cn } from "~/lib/utils"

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
import { getGallerySaveItemAriaLabel } from "./item-aria-label"
import { PlayableExpiryBadge } from "./playable-expiry-badge"
import { SaveDateGroupSection } from "./save-date-group-heading"
import { getItemTitle } from "./save-list-browser-model"
import {
  GALLERY_CARD_RADIUS_CLASS,
  GALLERY_GRID_CLASS,
  GALLERY_IMAGE_SIZES,
} from "./save-list-layout-constants"
import { TVBRO_FILTER_FREE_ENTER_CLASS } from "./save-list-motion-constants"
import { useSaveListSession } from "./save-list-session"
import {
  SaveListCardSkeleton,
  SaveListEmptyState,
  SaveListLoadingState,
} from "./save-list-state"

const PRIORITY_CARD_COUNT = 6

type MenuAnchorStyle = CSSVariableStyle<
  "--menu-anchor-left" | "--menu-anchor-top"
>

interface GallerySaveItemProps {
  readonly group: GalleryGroup
  readonly actions: LinkItemActions
  readonly extractingItems: ReadonlySet<string>
  readonly isHighlighted: boolean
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
  readonly onDelete: () => void
  readonly onReportIssue: () => void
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
  onDelete,
  onReportIssue,
  onChooseArtwork,
}: GallerySaveItemArtworkProps) => {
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
          aria-label="Extraction failed"
          className="size-8 text-muted-foreground"
        />
        <div className="z-10 flex flex-col items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onDelete}>
            <HugeiconsIcon icon={Delete02Icon} />
            Delete
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onReportIssue}
          >
            <HugeiconsIcon icon={Bug01Icon} />
            {linkCopy.actions.reportIssue}
          </Button>
        </div>
      </div>
    )
  }

  if (imagePath) {
    return (
      <TmdbImage
        path={imagePath}
        imageType={imageType}
        sizes={GALLERY_IMAGE_SIZES}
        isPriority={isPriority}
        alt={`Artwork for ${displayTitle}`}
        width={342}
        height={513}
      />
    )
  }

  if (isArtworkPending) {
    return (
      <SaveListCardSkeleton label={`Loading artwork for ${displayTitle}…`} />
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
      {onChooseArtwork ? (
        <Button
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
  readonly failedItem: LinkListItem | undefined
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
        error: failedMember?.extractionStatus?.error,
      }
  return {
    item,
    failedItem: failedMember,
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
      getLinkViewItemExtractedLinks(item).length > 0,
    statusSpec,
  }
}
const getSavedArtwork = (items: GalleryGroup["items"]) =>
  items.find((item) => item.artwork?.posterPath)?.artwork

const useGalleryCardArtwork = (group: GalleryGroup) => {
  const artworkLookup = useMediaArtworkLookup(
    group.artworkRequest,
    getSavedArtwork(group.items)
  )
  const artwork = artworkLookup.artwork ?? undefined
  const cardTitle = artwork?.collection?.title ?? group.displayTitle
  return { artworkLookup, artwork, cardTitle }
}

const GallerySaveItem = ({
  group,
  actions,
  extractingItems,
  isHighlighted,
  isPriority,
  currentTimeMs,
  onOpenItem,
  onOpenGroup,
}: GallerySaveItemProps) => {
  const {
    item,
    failedItem,
    isSingleItem,
    directLink,
    extractionState,
    isExtracting,
    isExtractionVisual,
    isFolderContainer,
    statusSpec,
  } = getGallerySingleItemState(group, extractingItems, currentTimeMs)
  const { artworkLookup, artwork, cardTitle } = useGalleryCardArtwork(group)
  const imagePath = artwork?.stillPath ?? artwork?.posterPath
  const imageType = artwork?.stillPath ? "still" : "poster"
  const isArtworkPending =
    group.artworkRequest !== undefined &&
    artworkLookup.artwork === undefined &&
    !artworkLookup.isFailed
  const isExtractionFailed = extractionState === "failed"
  const canOpenMenu = !isExtractionVisual || isExtractionFailed
  const issueItem = failedItem ?? item
  const shouldAutoSaveAllLinks = useShouldAutoSaveAllLinks()
  const shouldOfferLinkChoice =
    !shouldAutoSaveAllLinks &&
    isSingleItem &&
    item !== undefined &&
    !isExtractionVisual &&
    !item.metadata.extraction.selectionFinalized &&
    (item.metadata?.extraction?.extractedLinks?.length ?? 0) > 1
  const {
    menuGestureHandlers,
    consumeLongPress,
    isMenuOpen,
    setMenuOpen,
    onMenuOpenChangeComplete,
    anchorBoxRef,
    pointerAnchor,
  } = useCardMenu(canOpenMenu)
  const menuAnchorStyle: MenuAnchorStyle | undefined = pointerAnchor
    ? {
        "--menu-anchor-left": `${pointerAnchor.left}px`,
        "--menu-anchor-top": `${pointerAnchor.top}px`,
      }
    : undefined

  const handleActivate = () => {
    if (consumeLongPress()) {
      return
    }
    if (isExtractionVisual && isExtractionFailed) {
      setMenuOpen(true)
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
    itemTitle:
      artwork?.collection?.title ?? (item ? getItemTitle(item) : undefined),
    hasDirectLink: directLink !== undefined,
  })

  return (
    <article
      data-testid="gallery-save-item"
      data-highlighted={isHighlighted ? true : undefined}
      data-extraction-state={extractionState}
      className={cn(
        "group relative w-full",
        TVBRO_FILTER_FREE_ENTER_CLASS,
        "animate-in animation-duration-500 fill-mode-both fade-in slide-in-from-bottom-4 zoom-in-95 motion-reduce:animate-none"
      )}
    >
      {isExtractionVisual && !isExtractionFailed ? null : (
        <button
          type="button"
          data-nav-key={group.key}
          onClick={handleActivate}
          {...menuGestureHandlers}
          className={cn(
            GALLERY_CARD_RADIUS_CLASS,
            "absolute inset-0 z-1 cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          )}
          aria-label={activationLabel}
        />
      )}
      <GalleryCardArtworkFrame ref={anchorBoxRef}>
        <GallerySaveItemArtwork
          displayTitle={cardTitle}
          imagePath={imagePath}
          imageType={imageType}
          isArtworkPending={isArtworkPending}
          isExtractionVisual={isExtractionVisual}
          isExtractionFailed={isExtractionFailed}
          isFolderContainer={isFolderContainer}
          isPriority={isPriority}
          onDelete={() => {
            if (issueItem) {
              actions.remove(issueItem.url, issueItem.id)
            }
          }}
          onReportIssue={() => {
            if (issueItem) {
              openLinkDialog({ kind: "report", item: issueItem })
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
        {shouldOfferLinkChoice && item && actions.chooseLinks && (
          <Button
            type="button"
            variant="overlay"
            size="xs"
            aria-label={`Choose links for ${cardTitle}`}
            className="absolute bottom-4 left-1/2 z-10 h-10 -translate-x-1/2 sm:left-4 sm:translate-x-0"
            onClick={(event) => {
              event.stopPropagation()
              actions.chooseLinks?.(item)
            }}
          >
            Choose links
          </Button>
        )}
        {canOpenMenu && (
          <div
            data-nav-skip
            className={cn(
              "pointer-events-none absolute z-10 opacity-0 transition-opacity duration-150 has-[:focus-visible]:opacity-100 focus-within:pointer-events-auto motion-reduce:transition-none [&_svg]:size-7!",
              pointerAnchor
                ? "top-(--menu-anchor-top) left-(--menu-anchor-left) -translate-y-full"
                : "right-4 bottom-4"
            )}
            style={menuAnchorStyle}
          >
            {isSingleItem && item ? (
              <LinkItemMenu
                item={item}
                actions={actions}
                playableLink={directLink}
                showRemove
                isRefreshing={isExtracting}
                triggerLook="gallery-overlay"
                menuOpen={isMenuOpen}
                onMenuOpenChange={setMenuOpen}
                onMenuOpenChangeComplete={onMenuOpenChangeComplete}
                menuAlign={pointerAnchor ? "start" : "end"}
              />
            ) : (
              <GalleryGroupMenu
                group={group}
                actions={actions}
                triggerLook="gallery-overlay"
                menuOpen={isMenuOpen}
                onMenuOpenChange={setMenuOpen}
                onMenuOpenChangeComplete={onMenuOpenChangeComplete}
                menuAlign={pointerAnchor ? "start" : "end"}
              />
            )}
          </div>
        )}
      </GalleryCardArtworkFrame>
      <div className="px-1 pt-3 text-center">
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
  const { actions, extractingItems, isLoading, highlightedId } =
    useSaveListSession()
  const currentTimeMs = useCurrentTimeMs(currentTimeMsInput)
  const gridRef = useRef<HTMLDivElement>(null)
  useSpatialNavigation({
    containerRef: gridRef,
    viewKey: "library",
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
      <div ref={gridRef} className={GALLERY_GRID_CLASS}>
        {groups.map((group, index) => (
          <GallerySaveItem
            key={group.key}
            group={group}
            actions={actions}
            extractingItems={extractingItems}
            isHighlighted={group.items.some(
              (item) => item.id === highlightedId
            )}
            isPriority={index < PRIORITY_CARD_COUNT}
            currentTimeMs={currentTimeMs}
            onOpenItem={onOpenItem}
            onOpenGroup={onOpenGroup}
          />
        ))}
      </div>
    </SaveDateGroupSection>
  )
}
