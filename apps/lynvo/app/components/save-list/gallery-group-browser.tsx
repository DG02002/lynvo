import { useMemo, useRef } from "react"

import { LinkItemMenu } from "~/components/links/link-item-menu"
import { useWasLinkClicked } from "~/features/links/clicked-links"
import { useLinkFailure } from "~/features/links/link-failures"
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
import {
  hasExpiry,
  getSavedLinkInteractionState,
} from "~/features/links/saved-link-interaction"
import { sortMediaEntries } from "~/features/links/sort-media-entries"
import type { LinkListItem } from "~/features/links/types"
import { useExtractingKeys } from "~/features/links/use-link-actions"
import { findNextUnwatched } from "~/features/links/watch-progress"
import { BACK_DISMISS_PRIORITY, useBackDismiss } from "~/hooks/use-back-dismiss"
import {
  useBackKey,
  useSpatialNavigation,
} from "~/hooks/use-spatial-navigation"
import { joinNavKey } from "~/lib/navigation-keys"
import { useCurrentTimeMs } from "~/lib/use-coarse-time-bucket"

import { MobileBrowserTitle } from "./browser-title"
import { ChunkedItems } from "./chunked-items"
import {
  getExtractionStatusInput,
  getExtractionStatusTitleSpec,
  withLinkFailure,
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
import { PlayableExpiryBadge } from "./playable-expiry-badge"
import { ResolvableContainerRow } from "./resolvable-container-row"
import { RowSelectionContext, useListSelection } from "./row-selection"
import { findRepeatedNames, getRowSourceName } from "./save-list-browser-model"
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
  const directLinkTarget =
    directLink && getMediaNodeTargetOrUndefined(directLink)
  const failure = useLinkFailure(item.url, directLinkTarget)
  const isClicked = useWasLinkClicked(directLinkTarget)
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
              isResolving={extractionStatus === "waiting"}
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
      title={{
        value: rowDisplayTitle,
        isEpisodeName: isEpisodeRow && titleDisplay === "episode",
      }}
      titleExtractionStatus={withLinkFailure(
        getExtractionStatusTitleSpec(item, isExtracting),
        failure?.message
      )}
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
      isNew={shouldShowNewBadge}
      renderMenu={(menu) => (
        <LinkItemMenu
          menu={menu}
          item={item}
          actions={actions}
          playableLink={directLink}
          showRemove
          showChangeArtwork={false}
          isRefreshing={isExtracting}
          triggerLook="media-row"
        />
      )}
      onActivate={handleActivate}
      preloadHandlers={getFolderPreloadHandlers(item, actions, true)}
      isOpened={directLink?.opened === true}
      isClicked={isClicked}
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
  const extractingItems = useExtractingKeys(group.items.map((item) => item.url))
  const { actions } = useSaveListSession()
  const currentTimeMs = useCurrentTimeMs(
    currentTimeMsInput,
    group.items.some(hasExpiry)
  )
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
  const { titleDisplay, episodeNames } =
    useFolderTitleDisplay(canShowEpisodeNames)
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
  const viewKey = joinNavKey("group", group.key)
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
  useBackDismiss(isSelecting, selection.stop, BACK_DISMISS_PRIORITY.selection)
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
        data-immersive-browser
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
            title={<MobileBrowserTitle title={groupTitle} />}
            menu={
              <GalleryGroupMenu
                folderOptions={{ episodeNames }}
                group={group}
                actions={actions}
                onExit={onExit}
                triggerLook="media-row"
              />
            }
          />
        )}
        <div data-immersive-body className={GALLERY_GROUP_CONTENT_CLASS}>
          <SeasonArtworkAside as="div">
            <SeasonArtworkPanel
              displayTitle={groupTitle}
              artworkRequest={group.artworkRequest}
              savedArtwork={getGroupSavedArtwork(group)}
            />
          </SeasonArtworkAside>
          <div
            data-immersive-content
            data-nav-region="list"
            className="min-h-0 scroll-py-4 md:overflow-x-hidden md:overflow-y-auto md:overscroll-y-none"
          >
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
                  titleDisplay === "episode"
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

                      onRemove={() => actions.remove(item.url, item.id)}
                      rowKey={item.url}
                      displayTitle={displayTitle}
                      episodeStill={
                        group.artworkRequest?.mediaKind === "tv" &&
                        artworkSource?.kind === "episode"
                          ? {
                              show: getListedShow(item),
                              titleDisplay,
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
                    titleDisplay={titleDisplay}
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
