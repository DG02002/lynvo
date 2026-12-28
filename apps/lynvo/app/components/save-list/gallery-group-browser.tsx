import { useMemo, useRef } from "react"

import { LinkItemMenu } from "~/components/links/link-item-menu"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import {
  getLinkFileCount,
  isLinkIncomplete,
} from "~/features/links/link-metadata-accessors"
import {
  getGalleryItemLabel,
  getMediaArtworkRequest,
  getArtworkTitle,
  getMediaDisplayTitle,
  toListedShow,
  useMediaArtworkLookup,
} from "~/features/links/media-artwork"
import type { GalleryGroup, ListedShow } from "~/features/links/media-artwork"
import { getMediaNodeTargetOrUndefined } from "~/features/links/media-node-interaction"
import { openPlayableAndMarkOpened } from "~/features/links/open-in-player"
import { getSavedLinkInteractionState } from "~/features/links/saved-link-interaction"
import { sortMediaEntries } from "~/features/links/sort-media-entries"
import type { LinkListItem } from "~/features/links/types"
import { findNextUnwatched } from "~/features/links/watch-progress"
import {
  useBackKey,
  useSpatialNavigation,
} from "~/hooks/use-spatial-navigation"
import { useCurrentTimeMs } from "~/lib/use-coarse-time-bucket"

import { BrowserTitle } from "./browser-title"
import { ChunkedItems } from "./chunked-items"
import {
  getExtractionStatusInput,
  getExtractionStatusTitleSpec,
} from "./extraction-status-utils"
import {
  FinderArtworkDisplay,
  useFinderArtwork,
  useFinderEpisodeStill,
} from "./finder-media-artwork"
import { getFolderPreloadHandlers } from "./folder-preload"
import { GalleryGroupMenu } from "./gallery-group-menu"
import { getItemArtworkSource } from "./gallery-item-artwork"
import type { GalleryItemArtworkSource } from "./gallery-item-artwork"
import { getGroupSavedArtwork } from "./group-preload"
import {
  MediaListRow,
  MediaListRowMeta,
  getSaveListItemFallbackIcon,
  SaveListItemFallbackIcon,
  SaveListRowIcon,
} from "./media-list-row"
import { getShouldCenterMobileNewBadge } from "./new-badge"
import { PlayableExpiryBadge } from "./playable-expiry-badge"
import { ResolvableContainerRow } from "./resolvable-container-row"
import { RowSelectionContext, useListSelection } from "./row-selection"
import { findRepeatedNames, getRowSourceName } from "./save-list-browser-model"
import { FolderTitleDisplayToggleButton } from "./save-list-header-controls"
import {
  GALLERY_GROUP_CONTENT_CLASS,
  GALLERY_GROUP_EPISODE_STILL_SLOT_CLASS,
} from "./save-list-layout-constants"
import { useSaveListSession } from "./save-list-session"
import {
  ImmersiveBrowserHeader,
  SeasonArtworkAside,
} from "./save-list-shared-layout"
import { SeasonArtworkPanel } from "./season-artwork-panel"
import { SelectionHeader } from "./selection-header"
import { useFolderTitleDisplay } from "./use-folder-title-display"

interface GalleryGroupItemRowProps {
  readonly item: LinkListItem
  readonly actions: LinkItemActions
  readonly isExtracting: boolean
  readonly currentTimeMs: number
  readonly onOpenItem: (itemUrl: string) => void
  readonly itemLabel: string
  readonly isNameRepeated: boolean
  readonly displayTitle: string
  readonly titleDisplay: FolderTitleDisplay
  readonly show: ListedShow | undefined
  readonly shouldShowRowArtwork: boolean
  readonly artworkSource: GalleryItemArtworkSource | undefined
}

const GalleryGroupItemRow = ({
  item,
  actions,
  isExtracting,
  currentTimeMs,
  onOpenItem,
  itemLabel,
  isNameRepeated,
  displayTitle,
  titleDisplay,
  show,
  shouldShowRowArtwork,
  artworkSource,
}: GalleryGroupItemRowProps) => {
  const interactionState = getSavedLinkInteractionState(item, currentTimeMs)
  const { directLink, isDirectLinkExpired } = interactionState
  const extractionStatus = getExtractionStatusInput(item, isExtracting)
  const isExtractionVisual = extractionStatus !== "idle"
  const fallbackIconDescriptor = getSaveListItemFallbackIcon(
    extractionStatus,
    directLink !== undefined
  )
  const rowFallbackIcon = (
    <SaveListRowIcon
      className={
        fallbackIconDescriptor.isExtractionVisual || !isDirectLinkExpired
          ? undefined
          : "text-muted-foreground"
      }
    >
      <SaveListItemFallbackIcon descriptor={fallbackIconDescriptor} />
    </SaveListRowIcon>
  )
  const isSeasonFolder = artworkSource?.kind === "season"
  const isEpisodeRow = artworkSource?.kind === "episode"
  const episodeStill = useFinderEpisodeStill(
    isEpisodeRow ? artworkSource.label : itemLabel,
    undefined,
    {
      isEnabled: shouldShowRowArtwork && isEpisodeRow,
      show,
    }
  )
  const seasonPoster = useFinderArtwork(
    isSeasonFolder ? artworkSource.request : undefined,
    "poster"
  )
  const rowArtwork = isSeasonFolder ? seasonPoster : episodeStill
  const rowDisplayTitle =
    titleDisplay === "episode" && isEpisodeRow
      ? episodeStill.episodeDisplayTitle
      : displayTitle
  const shouldShowNewBadge =
    !isDirectLinkExpired && !isExtractionVisual && interactionState.isNew
  const shouldCenterMobileNewBadge = getShouldCenterMobileNewBadge(
    shouldShowRowArtwork && isEpisodeRow,
    titleDisplay
  )

  const handleActivate = () => {
    if (isExtractionVisual) {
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
  }

  return (
    <MediaListRow
      navKey={item.url}
      label={rowDisplayTitle}
      icon={
        shouldShowRowArtwork ? (
          <span className={GALLERY_GROUP_EPISODE_STILL_SLOT_CLASS}>
            <FinderArtworkDisplay
              label={itemLabel}
              fallbackIcon={rowFallbackIcon}
              isResolving={isExtractionVisual}
              isDimmed={isDirectLinkExpired}
              isWatched={directLink?.opened === true}
              imagePath={rowArtwork.imagePath}
              imageType={rowArtwork.imageType}
              isLookupPending={rowArtwork.isLookupPending}
              hasNoEpisodeStill={isEpisodeRow && episodeStill.hasNoEpisodeStill}
            />
          </span>
        ) : (
          rowFallbackIcon
        )
      }
      title={{ value: rowDisplayTitle }}
      titleExtractionStatus={getExtractionStatusTitleSpec(item, isExtracting)}
      meta={
        <>
          <MediaListRowMeta
            sourceName={getRowSourceName(item, isNameRepeated)}
            size={directLink?.size}
            itemCount={directLink ? undefined : getLinkFileCount(item)}
            hasMoreItems={isLinkIncomplete(item)}
          />
          {directLink?.expiry !== undefined && (
            <PlayableExpiryBadge expiresAt={directLink.expiry} />
          )}
        </>
      }
      newBadge={
        shouldShowNewBadge
          ? {
              mobilePlacement: shouldCenterMobileNewBadge
                ? "centered"
                : "metadata",
            }
          : undefined
      }
      overlay={
        <LinkItemMenu
          item={item}
          actions={actions}
          playableLink={directLink}
          showRemove
          showChangeArtwork={false}
          isRefreshing={isExtracting}
          triggerLook="media-row"
        />
      }
      onActivate={handleActivate}
      preloadHandlers={getFolderPreloadHandlers(item, actions, true)}
      isOpened={directLink?.opened === true}
      shouldStackIconOnMobile={shouldShowRowArtwork}
    />
  )
}

const getEntryName = ({
  itemLabel,
  artworkSource,
  artworkRequest,
}: {
  readonly itemLabel: string
  readonly artworkSource: GalleryItemArtworkSource | undefined
  readonly artworkRequest: ReturnType<typeof getMediaArtworkRequest>
}): string =>
  artworkSource?.kind === "episode" && artworkRequest
    ? `${artworkRequest.seasonNumber ?? ""}:${artworkRequest.episodeNumber ?? ""}`
    : itemLabel

const useGroupShow = (group: GalleryGroup) => {
  const { artwork } = useMediaArtworkLookup(
    group.artworkRequest,
    getGroupSavedArtwork(group)
  )
  return {
    groupTitle: getArtworkTitle(group.displayTitle, artwork, group.show),
    getListedShow: (item: LinkListItem) =>
      toListedShow(group.artworkRequest, artwork, item.artwork),
  }
}

interface GalleryGroupBrowserProps {
  readonly group: GalleryGroup
  readonly currentTimeMs?: number
  readonly onExit: () => void
  readonly onOpenItem: (itemUrl: string) => void
}

export const GalleryGroupBrowser = ({
  group,
  currentTimeMs: currentTimeMsInput,
  onExit,
  onOpenItem,
}: GalleryGroupBrowserProps) => {
  const { actions, extractingItems } = useSaveListSession()
  const currentTimeMs = useCurrentTimeMs(currentTimeMsInput)
  const [titleDisplay, toggleTitleDisplay] = useFolderTitleDisplay("episode")
  const itemLabels = useMemo(
    () => group.items.map((item) => getGalleryItemLabel(item)),
    [group.items]
  )
  const itemArtworkSources = useMemo(
    () => itemLabels.map((itemLabel) => getItemArtworkSource(itemLabel)),
    [itemLabels]
  )
  const canShowEpisodeNames =
    group.artworkRequest?.mediaKind === "tv" &&
    itemArtworkSources.some((source) => source?.kind === "episode")
  const groupTitleDisplay = canShowEpisodeNames ? titleDisplay : "filename"
  const sortedItemEntries = useMemo(() => {
    const itemEntries = group.items.map((item, itemIndex) => ({
      item,
      itemLabel: itemLabels[itemIndex] ?? "",
      artworkSource: itemArtworkSources[itemIndex],
      artworkRequest: getMediaArtworkRequest(itemLabels[itemIndex] ?? ""),
    }))
    return sortMediaEntries(itemEntries, (entry) => ({
      label: entry.itemLabel,
      isFolder: false,
      sizeBytes: 0,
      seasonNumber:
        entry.artworkSource?.kind === "episode"
          ? entry.artworkRequest?.seasonNumber
          : undefined,
      episodeNumber:
        entry.artworkSource?.kind === "episode"
          ? entry.artworkRequest?.episodeNumber
          : undefined,
    }))
  }, [group.items, itemLabels, itemArtworkSources])
  const repeatedNames = findRepeatedNames(sortedItemEntries.map(getEntryName))
  const nextEpisodeKey = useMemo(
    () =>
      canShowEpisodeNames
        ? findNextUnwatched(
            sortedItemEntries.map(({ item }) => ({
              key: item.url,
              isWatched: !getSavedLinkInteractionState(item, currentTimeMs)
                .isNew,
            }))
          )
        : undefined,
    [canShowEpisodeNames, currentTimeMs, sortedItemEntries]
  )
  const { groupTitle, getListedShow } = useGroupShow(group)
  const browserRef = useRef<HTMLElement>(null)
  const viewKey = `group\n${group.key}`
  useSpatialNavigation({
    containerRef: browserRef,
    viewKey,
    initialKey: nextEpisodeKey,
  })
  const selection = useListSelection({
    viewKey,
    keys: sortedItemEntries.map(({ item }) => item.url),
    containerRef: browserRef,
  })
  const isSelecting = selection.selectedKeys !== undefined
  useBackKey(isSelecting ? selection.stop : onExit)
  const deleteItems = (keys: ReadonlySet<string>) => {
    void actions.removeMany(group.items.filter(({ url }) => keys.has(url)))
    if (group.items.every(({ url }) => keys.has(url))) {
      onExit()
    }
  }

  return (
    <RowSelectionContext value={selection}>
      <section
        ref={browserRef}
        className="flex h-svh flex-col overflow-hidden bg-background"
      >
        {isSelecting ? (
          <SelectionHeader
            selection={selection}
            deleteDescription="You can save them again from their source links."
            onDelete={deleteItems}
          />
        ) : (
          <ImmersiveBrowserHeader
            onNavigateBack={onExit}
            title={<BrowserTitle title={groupTitle} />}
            center={
              canShowEpisodeNames ? (
                <div className="flex items-center justify-center px-1 md:px-0">
                  <FolderTitleDisplayToggleButton
                    titleDisplay={titleDisplay}
                    onToggle={toggleTitleDisplay}
                  />
                </div>
              ) : null
            }
            menu={
              <GalleryGroupMenu
                group={group}
                actions={actions}
                onExit={onExit}
                triggerLook="media-row"
              />
            }
          />
        )}
        <div className={GALLERY_GROUP_CONTENT_CLASS}>
          <SeasonArtworkAside as="div">
            <SeasonArtworkPanel
              displayTitle={groupTitle}
              artworkRequest={group.artworkRequest}
              savedArtwork={getGroupSavedArtwork(group)}
            />
          </SeasonArtworkAside>
          <div className="min-h-0 md:overflow-x-hidden md:overflow-y-auto md:overscroll-x-none md:overscroll-y-contain">
            <ChunkedItems
              items={sortedItemEntries}
              viewKey={viewKey}
              initialKey={nextEpisodeKey}
              className="divide-y divide-border/70"
              chunkClassName="flex flex-col divide-y divide-border/70"
              getKey={({ item }) => item.url}
              renderItem={(entry) => {
                const { item, itemLabel, artworkSource } = entry
                const displayTitle =
                  groupTitleDisplay === "episode"
                    ? (getMediaDisplayTitle(itemLabel) ?? itemLabel)
                    : itemLabel
                const isExtracting = extractingItems.has(item.url)
                const { directLink, isResolvableContainer } =
                  getSavedLinkInteractionState(item, currentTimeMs)
                const directLinkTarget =
                  directLink && getMediaNodeTargetOrUndefined(directLink)
                if (
                  directLink &&
                  directLinkTarget !== undefined &&
                  isResolvableContainer &&
                  getExtractionStatusInput(
                    item,
                    isExtracting && directLinkTarget !== item.url
                  ) === "idle"
                ) {
                  return (
                    <ResolvableContainerRow
                      key={item.id ?? item.url}
                      item={item}
                      link={directLink}
                      actions={actions}
                      isResolving={extractingItems.has(directLinkTarget)}
                      onRemove={() => actions.remove(item.url, item.id)}
                      rowKey={item.url}
                      displayTitle={displayTitle}
                      episodeStill={
                        group.artworkRequest?.mediaKind === "tv" &&
                        artworkSource?.kind === "episode"
                          ? {
                              show: getListedShow(item),
                              titleDisplay: groupTitleDisplay,
                              stackOnMobile: true,
                            }
                          : undefined
                      }
                    />
                  )
                }

                return (
                  <GalleryGroupItemRow
                    key={item.id ?? item.url}
                    item={item}
                    actions={actions}
                    isExtracting={isExtracting}
                    currentTimeMs={currentTimeMs}
                    onOpenItem={onOpenItem}
                    itemLabel={itemLabel}
                    isNameRepeated={repeatedNames.has(getEntryName(entry))}
                    displayTitle={displayTitle}
                    titleDisplay={groupTitleDisplay}
                    show={getListedShow(item)}
                    shouldShowRowArtwork={
                      group.artworkRequest?.mediaKind === "tv" &&
                      artworkSource !== undefined
                    }
                    artworkSource={artworkSource}
                  />
                )
              }}
            />
          </div>
        </div>
      </section>
    </RowSelectionContext>
  )
}
