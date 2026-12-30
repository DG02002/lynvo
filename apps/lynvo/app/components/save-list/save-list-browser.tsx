import { memo, useRef } from "react"

import { ExpandableFilename } from "~/components/expandable-filename"
import { LinkItemMenu } from "~/components/links/link-item-menu"
import { NewBadge } from "~/components/save-list/new-badge"
import { PlayableExpiryBadge } from "~/components/save-list/playable-expiry-badge"
import { useWasLinkClicked } from "~/features/links/clicked-links"
import { useFirstScreen } from "~/features/links/first-screen"
import { useLinkFailure } from "~/features/links/link-failures"
import {
  getLinkFileCount,
  isLinkIncomplete,
} from "~/features/links/link-metadata-accessors"
import { getMediaNodeTargetOrUndefined } from "~/features/links/media-node-interaction"
import { openPlayableAndMarkOpened } from "~/features/links/open-in-player"
import {
  hasExpiry,
  getSavedLinkInteractionState,
} from "~/features/links/saved-link-interaction"
import type { LinkListItem } from "~/features/links/types"
import {
  useIsExtracting,
  useIsHighlighted,
} from "~/features/links/use-link-actions"
import { useCardMenu } from "~/hooks/use-card-menu-gesture"
import { useSpatialNavigation } from "~/hooks/use-spatial-navigation"
import { useMinuteTimeBucket } from "~/lib/use-coarse-time-bucket"
import { cn } from "~/lib/utils"

import { ChunkedItems } from "./chunked-items"
import { ExtractionFailure } from "./extraction-failure"
import { ExtractionStatusTitle } from "./extraction-status"
import {
  getExtractionStatusInput,
  getExtractionStatusLabel,
  getExtractionStatusTitleSpec,
  getItemExtractionState,
  isPendingExtractionState,
  UNABLE_TO_LOAD_LABEL,
  withLinkFailure,
} from "./extraction-status-utils"
import { getFolderPreloadHandlers } from "./folder-preload"
import { getSaveListItemAriaLabel } from "./item-aria-label"
import {
  getSaveListItemFallbackIcon,
  MediaListRowMeta,
  RowMenuCell,
  SaveListItemFallbackIcon,
  SaveListRowIcon,
} from "./media-list-row"
import {
  MEDIA_LIST_ROW_HOVER_TINT_CLASS,
  MEDIA_LIST_ROW_OPENED_TINT_CLASS,
  MEDIA_LIST_ROW_TITLE_CLASS,
  LIBRARY_ROW_CONTENT_CLASS,
} from "./media-list-row-constants"
import { ResolvableContainerRow } from "./resolvable-container-row"
import { getRowState, getStatusTint } from "./row-state"
import {
  SAVE_LIST_SECTION_STACK_CLASS,
  SaveDateGroupSection,
} from "./save-date-group-heading"
import {
  findRepeatedNames,
  getItemShowTitle,
  getRowSourceName,
} from "./save-list-browser-model"
import { SAVE_LIST_FEEDBACK_RING_CLASSES } from "./save-list-feedback-ring-classes"
import { groupSaveListItems } from "./save-list-groups"
import { LIBRARY_VIEW_KEY } from "./save-list-layout-constants"
import { useSaveListSession } from "./save-list-session"
import { SaveListEmptyState, SaveListLoadingState } from "./save-list-state"

interface SaveListBrowserProps {
  items: Array<LinkListItem>
  onOpenItem: (itemUrl: string) => void
}

interface SaveListRootRowIconProps {
  readonly item: LinkListItem
  readonly isExtracting: boolean
  readonly directLinkLabel: string | undefined
  readonly isDirectLinkExpired: boolean
}

const SaveListRootRowIcon = ({
  item,
  isExtracting,
  directLinkLabel,
  isDirectLinkExpired,
}: SaveListRootRowIconProps) => {
  const extractionInput = getExtractionStatusInput(item, isExtracting)
  const fallbackIconDescriptor = getSaveListItemFallbackIcon(
    extractionInput,
    Boolean(directLinkLabel)
  )
  const fallbackIcon = (
    <SaveListItemFallbackIcon descriptor={fallbackIconDescriptor} />
  )

  if (directLinkLabel) {
    return (
      <SaveListRowIcon
        className={isDirectLinkExpired ? "text-muted-foreground" : undefined}
      >
        {fallbackIcon}
      </SaveListRowIcon>
    )
  }
  return <SaveListRowIcon>{fallbackIcon}</SaveListRowIcon>
}

interface SavedLinkRowProps {
  readonly item: LinkListItem
  readonly currentTimeMs: number
  readonly isNameRepeated: boolean
  readonly onOpenItem: (itemUrl: string) => void
}

const SavedLinkRow = memo(
  ({ item, currentTimeMs, isNameRepeated, onOpenItem }: SavedLinkRowProps) => {
    const isHighlighted = useIsHighlighted([item.id])
    const { actions } = useSaveListSession()
    const interactionState = getSavedLinkInteractionState(item, currentTimeMs)
    const { directLink, isDirectLinkExpired, isResolvableContainer } =
      interactionState
    const isExtracting = useIsExtracting(item.url)
    const directLinkTarget = directLink
      ? getMediaNodeTargetOrUndefined(directLink)
      : undefined

    const failure = useLinkFailure(item.url, directLinkTarget)
    const isClicked = useWasLinkClicked(directLinkTarget)
    const titleStatus = withLinkFailure(
      getExtractionStatusTitleSpec(item, isExtracting),
      failure?.message
    )
    const didFail = titleStatus.status === "failed"
    const extractionState = getItemExtractionState(item, isExtracting)
    const completedState = getRowState({
      isOpened: directLink?.opened === true,
      isClicked,
    })
    const isExtractionIncomplete = isPendingExtractionState(extractionState)
    const isRootItemNew =
      extractionState === "complete" &&
      !didFail &&
      !isClicked &&
      interactionState.isNew
    const { menu, menuGestureHandlers, consumeLongPress } = useCardMenu(
      !isExtractionIncomplete
    )

    if (
      directLink &&
      isResolvableContainer &&
      directLinkTarget !== undefined &&
      !isPendingExtractionState(
        getItemExtractionState(
          item,
          isExtracting && directLinkTarget !== item.url
        )
      )
    ) {
      return (
        <ResolvableContainerRow
          rowKey={item.url}
          item={item}
          link={directLink}
          actions={actions}

          onRemove={() => actions.remove(item.url, item.id)}
        />
      )
    }

    return (
      <div
        className={cn(
          "group relative flex items-stretch select-none",
          SAVE_LIST_FEEDBACK_RING_CLASSES.row.highlighted
        )}
        data-row-state={
          extractionState === "complete" ? completedState : extractionState
        }
        data-highlighted={isHighlighted ? true : undefined}
        data-preview-title={
          directLink?.expiry === undefined ? getItemShowTitle(item) : undefined
        }
        data-extraction-state={extractionState}
      >
        <div className={LIBRARY_ROW_CONTENT_CLASS}>
          <button
            type="button"
            data-nav-key={item.url}
            {...getFolderPreloadHandlers(item, actions, false)}
            {...menuGestureHandlers}
            disabled={isExtractionIncomplete}
            aria-label={getSaveListItemAriaLabel({
              itemTitle: getItemShowTitle(item),
              directLink,
              isExtractionIncomplete,
              extractionStatusLabel: getExtractionStatusLabel(
                extractionState,
                item.extractionStatus?.error
              ),
              isOpened: directLink?.opened === true,
              isNew: isRootItemNew,
            })}
            className={cn(
              "absolute inset-0 cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              !isExtractionIncomplete && MEDIA_LIST_ROW_HOVER_TINT_CLASS,
              directLink?.opened &&
                !isExtractionIncomplete &&
                MEDIA_LIST_ROW_OPENED_TINT_CLASS,
              getStatusTint(didFail, isClicked && !directLink?.opened),
              isExtractionIncomplete && "cursor-not-allowed"
            )}
            onClick={() => {
              if (consumeLongPress() || isExtractionIncomplete) {
                return
              }
              if (directLink) {
                void openPlayableAndMarkOpened({
                  actions,
                  itemUrl: item.url,
                  playableLink: directLink,
                  open: () => actions.play(directLink),
                })
                return
              }
              actions.markOpened(item.url, item.url)
              onOpenItem(item.url)
            }}
          />
          <div
            className={cn(
              "pointer-events-none relative min-w-0 flex-1 items-center gap-2 text-left md:gap-3",
              "flex",
              isDirectLinkExpired && "text-muted-foreground",
              isExtractionIncomplete && "text-muted-foreground"
            )}
          >
            <SaveListRootRowIcon
              item={item}
              isExtracting={isExtracting}
              directLinkLabel={directLink?.label}
              isDirectLinkExpired={isDirectLinkExpired}
            />
            <span className="min-w-0 flex-1">
              <ExtractionStatusTitle
                {...titleStatus}
                titleClassName={MEDIA_LIST_ROW_TITLE_CLASS}
              >
                <ExpandableFilename
                  value={directLink?.label || getItemShowTitle(item)}
                  className={MEDIA_LIST_ROW_TITLE_CLASS}
                  isInsideActivationOverlay
                />
                {didFail ? (
                  <ExtractionFailure
                    message={titleStatus.fallbackLabel ?? UNABLE_TO_LOAD_LABEL}
                    className="mt-1"
                  />
                ) : (
                  <span className="mt-1 flex min-w-0 items-center gap-2">
                    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground md:flex-nowrap">
                      <MediaListRowMeta
                        sourceName={getRowSourceName(item, isNameRepeated)}
                        size={directLink?.size}
                        itemCount={
                          directLink ? undefined : getLinkFileCount(item)
                        }
                        hasMoreItems={isLinkIncomplete(item)}
                      />
                      {directLink?.expiry !== undefined && (
                        <>
                          <span aria-hidden="true" className="hidden md:inline">
                            ·
                          </span>
                          <PlayableExpiryBadge expiresAt={directLink.expiry} />
                        </>
                      )}
                    </span>
                    {isRootItemNew && <NewBadge placement="details" />}
                  </span>
                )}
              </ExtractionStatusTitle>
            </span>
            {isRootItemNew && <NewBadge placement="row-end" />}
          </div>
        </div>
        <RowMenuCell>
          <LinkItemMenu
            item={item}
            actions={actions}
            playableLink={directLink}
            showRemove
            isRefreshing={isExtracting}
            triggerLook="media-row"
            menu={menu}
          />
        </RowMenuCell>
      </div>
    )
  }
)

export const SaveListBrowser = ({
  items,
  onOpenItem,
}: SaveListBrowserProps) => {
  const { isLoading } = useSaveListSession()
  const minuteTimeBucket = useMinuteTimeBucket(items.some(hasExpiry))
  const listRef = useRef<HTMLElement>(null)
  useFirstScreen(items, "list")
  useSpatialNavigation({
    containerRef: listRef,
    viewKey: LIBRARY_VIEW_KEY,
    isReady: !isLoading && items.length > 0,
  })

  if (isLoading) {
    return <SaveListLoadingState label="Loading saved links…" />
  }

  if (items.length === 0) {
    return <SaveListEmptyState />
  }

  const repeatedNames = findRepeatedNames(items.map(getItemShowTitle))
  const groupedItems = groupSaveListItems(items, minuteTimeBucket)

  return (
    <section
      data-nav-region="list"
      ref={listRef}
      className={SAVE_LIST_SECTION_STACK_CLASS}
    >
      {groupedItems.map((group, groupIndex) => (
        <SaveDateGroupSection key={group.key} label={group.label}>
          <ChunkedItems
            items={group.items}
            viewKey={LIBRARY_VIEW_KEY}
            startsNear={groupIndex === 0}
            className="divide-y divide-border/70"
            chunkClassName="flex flex-col divide-y divide-border/70"
            getKey={(item) => item.url}
            renderItem={(item) => (
              <SavedLinkRow
                key={item.id ?? item.url}
                item={item}
                currentTimeMs={minuteTimeBucket}
                isNameRepeated={repeatedNames.has(getItemShowTitle(item))}
                onOpenItem={onOpenItem}
              />
            )}
          />
        </SaveDateGroupSection>
      ))}
    </section>
  )
}

SavedLinkRow.displayName = "SavedLinkRow"
