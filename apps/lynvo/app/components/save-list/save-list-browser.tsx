import { useRef } from "react"

import { ExpandableFilename } from "~/components/expandable-filename"
import { LinkItemMenu } from "~/components/links/link-item-menu"
import { NewBadge } from "~/components/save-list/new-badge"
import { PlayableExpiryBadge } from "~/components/save-list/playable-expiry-badge"
import {
  getLinkFileCount,
  isLinkIncomplete,
} from "~/features/links/link-metadata-accessors"
import { getMediaNodeTargetOrUndefined } from "~/features/links/media-node-interaction"
import { openPlayableAndMarkOpened } from "~/features/links/open-in-player"
import { getSavedLinkInteractionState } from "~/features/links/saved-link-interaction"
import type { LinkListItem } from "~/features/links/types"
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
} from "./extraction-status-utils"
import { getFolderPreloadHandlers } from "./folder-preload"
import { getSaveListItemAriaLabel } from "./item-aria-label"
import {
  getSaveListItemFallbackIcon,
  MediaListRowMeta,
  SaveListItemFallbackIcon,
  SaveListRowIcon,
} from "./media-list-row"
import {
  MEDIA_LIST_ROW_HOVER_TINT_CLASS,
  MEDIA_LIST_ROW_MENU_CELL_CLASS,
  MEDIA_LIST_ROW_OPENED_TINT_CLASS,
  MEDIA_LIST_ROW_TITLE_CLASS,
} from "./media-list-row-constants"
import { ResolvableContainerRow } from "./resolvable-container-row"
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

export const SaveListBrowser = ({
  items,
  onOpenItem,
}: SaveListBrowserProps) => {
  const { actions, extractingItems, highlightedId, isLoading } =
    useSaveListSession()
  const minuteTimeBucket = useMinuteTimeBucket()
  const listRef = useRef<HTMLElement>(null)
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
    <section ref={listRef} className={SAVE_LIST_SECTION_STACK_CLASS}>
      {groupedItems.map((group, groupIndex) => (
        <SaveDateGroupSection key={group.key} label={group.label}>
          <ChunkedItems
            items={group.items}
            viewKey={LIBRARY_VIEW_KEY}
            startsNear={groupIndex === 0}
            className="divide-y divide-border/70"
            chunkClassName="flex flex-col divide-y divide-border/70"
            getKey={(item) => item.url}
            renderItem={(item) => {
              const itemKey = item.id ?? item.url
              const interactionState = getSavedLinkInteractionState(
                item,
                minuteTimeBucket
              )
              const { directLink, isDirectLinkExpired, isResolvableContainer } =
                interactionState
              const isExtracting = extractingItems.has(item.url)
              const directLinkTarget = directLink
                ? getMediaNodeTargetOrUndefined(directLink)
                : undefined
              const extractionState = getItemExtractionState(item, isExtracting)
              const isExtractionIncomplete =
                isPendingExtractionState(extractionState)
              const isRootItemNew =
                extractionState === "complete" && interactionState.isNew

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
                    key={itemKey}
                    item={item}
                    link={directLink}
                    actions={actions}
                    isResolving={extractingItems.has(directLinkTarget)}
                    onRemove={() => actions.remove(item.url, item.id)}
                  />
                )
              }

              return (
                <div
                  key={itemKey}
                  className={cn(
                    "group relative flex items-stretch",
                    SAVE_LIST_FEEDBACK_RING_CLASSES.row.highlighted
                  )}
                  data-highlighted={
                    highlightedId === item.id ? true : undefined
                  }
                  data-extraction-state={extractionState}
                >
                  <div className="flex min-h-20 min-w-0 flex-1 items-center gap-0 py-4 ps-3 md:gap-3 md:px-4 md:py-5">
                    <button
                      type="button"
                      data-nav-key={item.url}
                      {...getFolderPreloadHandlers(item, actions, false)}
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
                        !isExtractionIncomplete &&
                          MEDIA_LIST_ROW_HOVER_TINT_CLASS,
                        directLink?.opened &&
                          !isExtractionIncomplete &&
                          MEDIA_LIST_ROW_OPENED_TINT_CLASS,
                        isExtractionIncomplete && "cursor-not-allowed"
                      )}
                      onClick={() => {
                        if (isExtractionIncomplete) {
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
                          {...getExtractionStatusTitleSpec(item, isExtracting)}
                          titleClassName={MEDIA_LIST_ROW_TITLE_CLASS}
                        >
                          <ExpandableFilename
                            value={directLink?.label || getItemShowTitle(item)}
                            className={MEDIA_LIST_ROW_TITLE_CLASS}
                            isInsideActivationOverlay
                          />
                          {extractionState === "failed" ? (
                            <ExtractionFailure
                              message={getExtractionStatusLabel(
                                extractionState,
                                item.extractionStatus?.error
                              )}
                              onRetry={() => actions.retry(item.url)}
                              className="mt-1"
                            />
                          ) : (
                            <span className="mt-1 flex min-w-0 items-center gap-2">
                              <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground md:flex-nowrap">
                                <MediaListRowMeta
                                  sourceName={getRowSourceName(
                                    item,
                                    repeatedNames.has(getItemShowTitle(item))
                                  )}
                                  size={directLink?.size}
                                  itemCount={
                                    directLink
                                      ? undefined
                                      : getLinkFileCount(item)
                                  }
                                  hasMoreItems={isLinkIncomplete(item)}
                                />
                                {directLink?.expiry !== undefined && (
                                  <>
                                    <span
                                      aria-hidden="true"
                                      className="hidden md:inline"
                                    >
                                      ·
                                    </span>
                                    <PlayableExpiryBadge
                                      expiresAt={directLink.expiry}
                                    />
                                  </>
                                )}
                              </span>
                              {isRootItemNew && (
                                <NewBadge placement="details" />
                              )}
                            </span>
                          )}
                        </ExtractionStatusTitle>
                      </span>
                      {isRootItemNew && <NewBadge placement="row-end" />}
                    </div>
                  </div>
                  <div
                    className={cn(
                      "relative flex items-center justify-center",
                      MEDIA_LIST_ROW_MENU_CELL_CLASS
                    )}
                  >
                    <LinkItemMenu
                      item={item}
                      actions={actions}
                      playableLink={directLink}
                      showRemove
                      isRefreshing={isExtracting}
                      triggerLook="media-row"
                    />
                  </div>
                </div>
              )
            }}
          />
        </SaveDateGroupSection>
      ))}
    </section>
  )
}
