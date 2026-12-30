import { PlayIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { memo, useMemo, useRef, useState } from "react"
import type { ReactNode, RefObject } from "react"
import { collectConfidentDescendantIdentities } from "~shared/folder-media-identity"

import { CopyIcon } from "~/components/links/copy-icon"
import { LinkActionsDotMenu } from "~/components/links/link-actions-dot-menu"
import { LinkItemMenu } from "~/components/links/link-item-menu"
import { useCopyFeedback } from "~/components/links/use-copy-feedback"
import { PlayableExpiryBadge } from "~/components/save-list/playable-expiry-badge"
import { Button } from "~/components/ui/button"
import { useWasLinkClicked } from "~/features/links/clicked-links"
import { getCopyableLinks } from "~/features/links/copyable-links"
import {
  getEpisodeListing,
  getItemTitle,
  getStoredArtworkRequest,
} from "~/features/links/episode-listing"
import { useLinkFailure } from "~/features/links/link-failures"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { isLinkIncomplete } from "~/features/links/link-metadata-accessors"
import { isPlayableLinkFresh } from "~/features/links/link-playback-metadata"
import {
  getArtworkTitle,
  getItemPageShow,
  getMediaDisplayTitle,
  getShowArtworkRequest,
  getShowFolderArtworkRequest,
  getShowFolderName,
  hasEpisodeMarker,
  isShowSeasonListing,
  toListedShow,
  useMediaArtworkLookup,
} from "~/features/links/media-artwork"
import type { ListedShow } from "~/features/links/media-artwork"
import {
  getMediaNodeKey,
  getMediaNodeInteractionState,
  getMediaNodeTargetOrUndefined,
  isMirrorResolvableMediaNode,
} from "~/features/links/media-node-interaction"
import { openPlayableAndMarkOpened } from "~/features/links/open-in-player"
import { sortMediaNodes } from "~/features/links/sort-media-entries"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"
import { useIsExtracting } from "~/features/links/use-link-actions"
import { findNextUnwatched } from "~/features/links/watch-progress"
import { BACK_DISMISS_PRIORITY, useBackDismiss } from "~/hooks/use-back-dismiss"
import {
  useBackKey,
  useSpatialNavigation,
} from "~/hooks/use-spatial-navigation"
import { copyText } from "~/lib/copy-text"
import { NAV_KEY_SEPARATOR } from "~/lib/navigation-keys"
import { openInSpecificPlayer } from "~/lib/player-utils"
import type { PlayerDefinition } from "~/lib/player-utils"
import { createIntentPreloadHandlers } from "~/lib/preload-intent"
import { useMinuteTimeBucket } from "~/lib/use-coarse-time-bucket"
import { cn } from "~/lib/utils"

import { BrowserTitle, MobileBrowserTitle } from "./browser-title"
import { ChunkedItems } from "./chunked-items"
import { withLinkFailure } from "./extraction-status-utils"
import {
  EpisodeStillSlot,
  FinderArtworkDisplay,
  useFinderCollectionArtworkRequest,
  useFinderEpisodeStill,
  useFinderMovieArtwork,
} from "./finder-media-artwork"
import { preloadFolderArtwork } from "./folder-preload"
import {
  FolderTabs,
  getFolderSelects,
  HeaderFolderTabs,
  StackedFolderSelects,
} from "./folder-tabs"
import { FolderTree, MobileFolderTreeToggle } from "./folder-tree"
import { ItemFailureNote } from "./item-failure-note"
import {
  MediaListRowMeta,
  MediaListRow,
  SaveListRowIcon,
} from "./media-list-row"
import { ResolvableContainerRow } from "./resolvable-container-row"
import { RowSelectionContext, useListSelection } from "./row-selection"
import type { FolderLevel } from "./save-list-browser-model"
import {
  getFolderIcon,
  getFolderVisualState,
  getResolvableSourceName,
} from "./save-list-browser-model"
import {
  FINDER_FOLDER_CONTENT_GRID_CLASS,
  GALLERY_GROUP_CONTENT_CLASS,
  SAVE_LIST_BROWSER_LAYOUT_CLASS,
} from "./save-list-layout-constants"
import { SaveListRowPoster } from "./save-list-row-poster"
import { useSaveListSession } from "./save-list-session"
import {
  ImmersiveBrowserHeader,
  SeasonArtworkAside,
} from "./save-list-shared-layout"
import { SeasonArtworkPanel } from "./season-artwork-panel"
import { SelectionHeader } from "./selection-header"
import { useFinderBrowserState } from "./use-finder-browser-state"
import { useFolderTitleDisplay } from "./use-folder-title-display"

interface FinderBrowserProps {
  item: LinkViewItem
  onExit: () => void
}

interface FinderEmptyStateProps {
  item: LinkViewItem
  actions: LinkItemActions
  browserRef: RefObject<HTMLElement | null>
  refreshing: boolean
  onExit: () => void
  contentRef: RefObject<HTMLDivElement | null>
}

const REMOVAL_DESCRIPTION =
  "This only changes your library. Refresh the saved link to bring everything back."

const getFinderRowDisplayTitle = (
  link: ExtractedLink,
  titleDisplay: "episode" | "filename",
  parentFolderName?: string
) =>
  titleDisplay === "episode"
    ? (getMediaDisplayTitle(link.label, parentFolderName) ?? link.label)
    : link.label

interface SaveListBrowserItemIconProps {
  readonly label: string
  readonly parentFolderName?: string
  readonly presentation: "link-poster" | "container-poster" | "icon"
  readonly rowFallbackIcon: ReactNode
  readonly isExpired: boolean
}

const getSaveListBrowserItemIconPresentation = (
  shouldShowRowPosters: boolean,
  isFolder: boolean
) => {
  if (!shouldShowRowPosters) {
    return "icon"
  }

  if (isFolder) {
    return "container-poster"
  }

  return "link-poster"
}

const SaveListBrowserItemIcon = ({
  label,
  parentFolderName,
  presentation,
  rowFallbackIcon,
  isExpired,
}: SaveListBrowserItemIconProps) => {
  if (presentation === "link-poster") {
    return (
      <SaveListRowPoster
        label={label}
        parentFolderName={parentFolderName}
        fallbackIcon={rowFallbackIcon}
        isDimmed={isExpired}
      />
    )
  }

  if (presentation === "container-poster") {
    return (
      <SaveListRowPoster
        label={label}
        parentFolderName={parentFolderName}
        isContainer
        isIconWhenArtworkMissing
        fallbackIcon={rowFallbackIcon}
        isDimmed={isExpired}
      />
    )
  }

  return (
    <SaveListRowIcon
      className={isExpired ? "text-muted-foreground" : undefined}
    >
      {rowFallbackIcon}
    </SaveListRowIcon>
  )
}

const FinderEmptyState = ({
  item,
  actions,
  browserRef,
  refreshing,
  onExit,
  contentRef,
}: FinderEmptyStateProps) => (
  <section
    ref={browserRef}
    data-immersive-browser
    className={cn(
      SAVE_LIST_BROWSER_LAYOUT_CLASS,
      "flex h-svh flex-col overflow-hidden bg-background"
    )}
  >
    <ImmersiveBrowserHeader
      onNavigateBack={onExit}
      title={<BrowserTitle title={getItemTitle(item)} />}
      menu={
        <LinkItemMenu
          item={item}
          actions={actions}
          showRemove
          onRemoved={onExit}
          isRefreshing={refreshing}
          triggerLook="media-row"
          folderOptions={{}}
        />
      }
    />
    <div
      data-immersive-content
      data-nav-region="list"
      ref={contentRef}
      className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-x-hidden scroll-py-4 px-6 py-10 text-center"
    >
      <ItemFailureNote target={item.url} />
      <div className="flex flex-col gap-1">
        <p className="font-medium">No playable links</p>
        <p className="text-sm text-muted-foreground">
          Find playable links for this saved link.
        </p>
      </div>
      <Button variant="outline" onClick={() => actions.showLinks(item.url)}>
        Find playable links
      </Button>
    </div>
  </section>
)

interface FinderBrowserLinkRowProps {
  readonly item: LinkViewItem
  readonly link: ExtractedLink
  readonly linkKey: string
  readonly actions: LinkItemActions
  readonly parentFolderName?: string
  readonly show?: ListedShow
  readonly isEpisodeListing: boolean
  readonly shouldStackEpisodeStill: boolean
  readonly titleDisplay: FolderTitleDisplay
  readonly displayTitle: string
  readonly onActivateLink: (link: ExtractedLink) => Promise<void>
  readonly onPreloadLink: (link: ExtractedLink) => void
  readonly onRefreshFolder: (
    linkKey: string,
    folderUrl: string
  ) => Promise<void>
}

const FinderBrowserLinkRow = memo(
  ({
    item,
    link,
    linkKey,
    actions,
    parentFolderName,
    show,
    isEpisodeListing,
    shouldStackEpisodeStill,
    titleDisplay,
    displayTitle,
    onActivateLink,
    onPreloadLink,
    onRefreshFolder,
  }: FinderBrowserLinkRowProps) => {
    const currentTimeMs = useMinuteTimeBucket(Boolean(link.expiry))
    const linkTarget = getMediaNodeTargetOrUndefined(link)
    const copyFeedback = useCopyFeedback(() => copyText(linkTarget ?? ""))
    const { isFolder } = getMediaNodeInteractionState(link)
    const folderUrl =
      isFolder && link.mediaNodeKind !== "group" && !link.copyOnly
        ? linkTarget
        : undefined
    const isEpisodeRow =
      isEpisodeListing && hasEpisodeMarker(link.label, parentFolderName)
    const isExpired = !isFolder && !isPlayableLinkFresh(link, currentTimeMs)
    const isResolving = useIsExtracting(linkTarget)
    const failure = useLinkFailure(linkTarget)
    const isClicked = useWasLinkClicked(linkTarget)
    const episodeStill = useFinderEpisodeStill(link.label, parentFolderName, {
      isEnabled: isEpisodeRow,
      show,
    })
    const rowDisplayTitle =
      isEpisodeRow && titleDisplay === "episode"
        ? episodeStill.episodeDisplayTitle
        : displayTitle
    const shouldStackIconOnMobile = shouldStackEpisodeStill && isEpisodeRow
    const rowFallbackIcon = (
      <HugeiconsIcon
        icon={isFolder ? getFolderIcon(link, false) : PlayIcon}
        className="size-6"
      />
    )
    const rowStatusIcon = isResolving ? (
      <span
        aria-label={`Loading ${link.label}…`}
        className="loading-skeleton-pulse inline-flex"
        role="status"
      >
        {rowFallbackIcon}
      </span>
    ) : (
      rowFallbackIcon
    )
    const episodeStillElement = (
      <FinderArtworkDisplay
        label={link.label}
        fallbackIcon={rowFallbackIcon}
        isResolving={isResolving}
        isDimmed={isExpired}
        isWatched={link.opened === true}
        imagePath={episodeStill.imagePath}
        imageType={episodeStill.imageType}
        isLookupPending={episodeStill.isLookupPending}
        hasNoEpisodeStill={episodeStill.hasNoEpisodeStill}
      />
    )
    const renderRowIcon = (): ReactNode => {
      if (link.copyOnly) {
        return (
          <SaveListRowIcon>
            <CopyIcon isCopied={copyFeedback.isCopied} className="size-6" />
          </SaveListRowIcon>
        )
      }
      if (!isEpisodeRow) {
        return (
          <SaveListBrowserItemIcon
            label={link.label}
            parentFolderName={parentFolderName}
            presentation={getSaveListBrowserItemIconPresentation(
              isEpisodeListing,
              isFolder
            )}
            rowFallbackIcon={rowStatusIcon}
            isExpired={isExpired}
          />
        )
      }
      return (
        <EpisodeStillSlot
          stackOnMobile={shouldStackEpisodeStill}
          mobileFallback={
            <SaveListRowIcon
              className={isExpired ? "text-muted-foreground" : undefined}
            >
              {rowStatusIcon}
            </SaveListRowIcon>
          }
        >
          {episodeStillElement}
        </EpisodeStillSlot>
      )
    }
    const rowIcon = renderRowIcon()
    const openLinkInPlayer = (player: PlayerDefinition) => {
      if (linkTarget === undefined) {
        return
      }
      void openPlayableAndMarkOpened({
        actions,
        itemUrl: item.url,
        playableLink: link,
        open: () =>
          openInSpecificPlayer({ url: linkTarget, title: link.label }, player),
      })
    }

    return (
      <MediaListRow
        navKey={linkKey}
        label={rowDisplayTitle}
        icon={rowIcon}
        title={{
          value: rowDisplayTitle,
          isEpisodeName: isEpisodeRow && titleDisplay === "episode",
        }}
        titleExtractionStatus={withLinkFailure(
          { status: isResolving ? "waiting" : "idle" },
          failure?.message
        )}
        meta={
          <>
            <MediaListRowMeta
              sourceName={getResolvableSourceName(link, item)}
              size={link.size}
            />
            {!isFolder && link.expiry !== undefined && (
              <PlayableExpiryBadge expiresAt={link.expiry} />
            )}
          </>
        }
        isNew={!link.opened && !isExpired}
        renderMenu={
          isResolving
            ? undefined
            : (menu) => (
                <LinkActionsDotMenu
                  menu={menu}
                  itemLabel={link.label}
                  copyableLinks={
                    link.mediaNodeKind === "group"
                      ? undefined
                      : getCopyableLinks({ sourceUrl: item.url, link })
                  }
                  onOpenInPlayer={openLinkInPlayer}
                  onRefresh={
                    folderUrl
                      ? () => void onRefreshFolder(linkKey, folderUrl)
                      : undefined
                  }
                  isPlayable={!isFolder && !link.copyOnly}
                  removeRequest={{
                    copy: {
                      title: isFolder
                        ? "Remove this folder?"
                        : "Remove this file?",
                      description: REMOVAL_DESCRIPTION,
                      confirmLabel: "Remove",
                    },
                    onRemove: () => actions.removeLinks?.(item.url, [linkKey]),
                  }}
                />
              )
        }
        onActivate={
          link.copyOnly
            ? () => void copyFeedback.copyLink()
            : () => void onActivateLink(link)
        }
        preloadHandlers={createIntentPreloadHandlers(() => onPreloadLink(link))}
        isOpened={link.opened === true}
        isClicked={isClicked}
        shouldStackIconOnMobile={shouldStackIconOnMobile}
        buttonClassName={isExpired ? "text-muted-foreground" : undefined}
        buttonDataAttributes={{
          "data-folder-state": isFolder
            ? getFolderVisualState(link, false)
            : undefined,
        }}
      />
    )
  }
)

interface FinderListingOptions {
  readonly item: LinkViewItem
  readonly currentLinks: ReturnType<
    typeof useFinderBrowserState
  >["currentLinks"]
  readonly currentFolderLabel: string
  readonly folderPath: ReturnType<typeof useFinderBrowserState>["folderPath"]
  readonly shouldShowRowPosters: boolean
}

const useFinderListing = ({
  item,
  currentLinks,
  currentFolderLabel,
  folderPath,
  shouldShowRowPosters,
}: FinderListingOptions) => {
  const listing = useMemo(
    () =>
      getEpisodeListing(
        item,
        currentLinks,
        folderPath.map(({ label }) => label)
      ),
    [currentLinks, folderPath, item]
  )
  const { parentFolderName } = listing
  const isEpisodeListing = shouldShowRowPosters && listing.isEpisodeListing
  const sharedSeasonIdentity = isEpisodeListing
    ? listing.sharedSeasonIdentity
    : undefined
  const seasonArtworkRequest = isEpisodeListing
    ? listing.seasonArtworkRequest
    : undefined
  const pageShow = useMemo(
    () =>
      shouldShowRowPosters && !isEpisodeListing
        ? getItemPageShow(item, [
            ...collectConfidentDescendantIdentities(
              currentLinks,
              parentFolderName
            ).values(),
          ])
        : undefined,
    [
      currentLinks,
      isEpisodeListing,
      item,
      parentFolderName,
      shouldShowRowPosters,
    ]
  )
  const showFolderArtworkRequest = useMemo(() => {
    const isSeasonFolder =
      shouldShowRowPosters &&
      !isEpisodeListing &&
      isShowSeasonListing(currentFolderLabel, currentLinks)
    if (!pageShow && !isSeasonFolder) {
      return undefined
    }
    return (
      getStoredArtworkRequest(item) ??
      (pageShow
        ? getShowArtworkRequest(pageShow)
        : getShowFolderArtworkRequest(currentFolderLabel))
    )
  }, [
    currentFolderLabel,
    currentLinks,
    isEpisodeListing,
    item,
    pageShow,
    shouldShowRowPosters,
  ])
  const collectionArtworkRequest = useFinderCollectionArtworkRequest({
    currentFolderLabel,
    currentLinks,
    isEnabled:
      showFolderArtworkRequest === undefined &&
      shouldShowRowPosters &&
      sharedSeasonIdentity === undefined,
  })
  const movieArtwork = useFinderMovieArtwork({
    item,
    isEnabled:
      shouldShowRowPosters &&
      !isEpisodeListing &&
      showFolderArtworkRequest === undefined,
  })
  const folderArtworkRequest =
    showFolderArtworkRequest ??
    collectionArtworkRequest ??
    movieArtwork?.artworkRequest
  const show = sharedSeasonIdentity ?? pageShow
  const { artwork } = useMediaArtworkLookup(
    show && (seasonArtworkRequest ?? showFolderArtworkRequest),
    item.artwork
  )
  const showTitles = show
    ? [show.requestTitle, artwork?.identity?.title ?? show.requestTitle]
    : []
  return {
    getFolderName: (label: string, parentPath: ReadonlyArray<FolderLevel>) =>
      getShowFolderName(
        label,
        showTitles,
        parentPath.map((folder) => folder.label)
      ),
    showTitle:
      show &&
      getArtworkTitle(show.displayTitle, artwork, {
        seasonNumber: show.seasonNumber,
      }),
    parentFolderName,
    isEpisodeListing,
    sharedSeasonIdentity,
    seasonArtworkRequest,
    listedShow: toListedShow(seasonArtworkRequest, artwork, item.artwork),
    folderArtworkRequest,
    movieTitle: movieArtwork?.displayTitle,
  }
}

const useSelectionBack = (
  { selectedKeys, stop }: ReturnType<typeof useListSelection>,
  onBack: () => void
): void => {
  const isSelecting = selectedKeys !== undefined
  useBackDismiss(isSelecting, stop, BACK_DISMISS_PRIORITY.selection)
  useBackKey(isSelecting ? stop : onBack)
}

const getBodyClass = (hasArtworkPanel: boolean, hasTabs: boolean): string => {
  if (hasArtworkPanel) {
    return GALLERY_GROUP_CONTENT_CLASS
  }
  return hasTabs
    ? "flex min-h-0 flex-1 flex-col"
    : FINDER_FOLDER_CONTENT_GRID_CLASS
}

export const FinderBrowser = ({ item, onExit }: FinderBrowserProps) => {
  const { actions, shouldShowRowPosters } = useSaveListSession()
  const [isMobileFolderTreeOpen, setIsMobileFolderTreeOpen] = useState(false)
  const {
    rootLinks,
    folderPath,
    currentLinks,
    contentRef,
    openFolder,
    openLink,
    refreshFolder,
    navigateToParentFolder,
    selectRoot,
    tabLevels,
    hasTabs,
    folderTabs,
  } = useFinderBrowserState({ item, actions, onExit })
  const preloadLink = (
    link: ExtractedLink,
    parentPath: ReadonlyArray<FolderLevel> = folderPath
  ) => {
    if (shouldShowRowPosters && link.children?.length) {
      preloadFolderArtwork(item, link.children, [
        ...parentPath.map(({ label }) => label),
        link.label,
      ])
    }
  }
  const currentFolderLabel = folderPath.at(-1)?.label ?? getItemTitle(item)
  const {
    parentFolderName,
    isEpisodeListing,
    sharedSeasonIdentity,
    seasonArtworkRequest,
    listedShow,
    folderArtworkRequest,
    movieTitle,
    showTitle,
    getFolderName,
  } = useFinderListing({
    item,
    currentLinks,
    currentFolderLabel,
    folderPath,
    shouldShowRowPosters,
  })
  const shouldShowArtworkPanel =
    (isEpisodeListing && sharedSeasonIdentity !== undefined) ||
    folderArtworkRequest !== undefined
  const sortedCurrentLinks = useMemo(
    () => sortMediaNodes(currentLinks),
    [currentLinks]
  )
  const { titleDisplay, episodeNames } = useFolderTitleDisplay(isEpisodeListing)
  const nextEpisodeKey = useMemo(
    () =>
      isEpisodeListing
        ? findNextUnwatched(
            sortedCurrentLinks.map((link) => ({
              key: getMediaNodeKey(link),
              isWatched: link.opened === true,
            }))
          )
        : undefined,
    [isEpisodeListing, sortedCurrentLinks]
  )
  const refreshing = useIsExtracting(item.url)
  const browserRef = useRef<HTMLElement>(null)
  const viewKey = [item.url, ...folderPath.map((folder) => folder.id)].join(
    NAV_KEY_SEPARATOR
  )
  useSpatialNavigation({
    containerRef: browserRef,
    viewKey,
    initialKey: nextEpisodeKey,
  })
  const selection = useListSelection({
    viewKey,
    keys: sortedCurrentLinks.map(getMediaNodeKey),
    containerRef: browserRef,
  })

  useSelectionBack(selection, navigateToParentFolder)

  const folderSelects = getFolderSelects({
    levels: tabLevels,
    getFolderName,
    onSelectFolder: (link: ExtractedLink, path: Array<FolderLevel>) =>
      void openFolder(link, path),
    onPreloadFolder: preloadLink,
  })

  if (rootLinks.length === 0) {
    return (
      <FinderEmptyState
        browserRef={browserRef}
        item={item}
        actions={actions}
        refreshing={refreshing}
        onExit={onExit}
        contentRef={contentRef}
      />
    )
  }

  return (
    <RowSelectionContext value={selection}>
      <section
        data-immersive-browser
        ref={browserRef}
        className={cn(
          SAVE_LIST_BROWSER_LAYOUT_CLASS,
          "flex h-svh flex-col overflow-hidden bg-background"
        )}
      >
        {selection.selectedKeys !== undefined ? (
          <SelectionHeader
            selection={selection}
            deleteDescription={REMOVAL_DESCRIPTION}
            onDelete={(keys) => actions.removeLinks?.(item.url, keys)}
          />
        ) : (
          <ImmersiveBrowserHeader
            onNavigateBack={navigateToParentFolder}
            title={
              shouldShowArtworkPanel ? (
                <>
                  <MobileBrowserTitle
                    title={showTitle ?? movieTitle ?? currentFolderLabel}
                  />
                  <HeaderFolderTabs selects={folderSelects} />
                </>
              ) : (
                <BrowserTitle
                  title={showTitle ?? movieTitle ?? getItemTitle(item)}
                />
              )
            }
            menu={
              <LinkItemMenu
                folderOptions={{ episodeNames, folderTabs }}
                item={item}
                actions={actions}
                showRemove
                onRemoved={onExit}
                isRefreshing={refreshing}
                triggerLook="media-row"
              />
            }
          />
        )}

        <div
          data-immersive-body
          className={getBodyClass(shouldShowArtworkPanel, hasTabs)}
        >
          {shouldShowArtworkPanel && (
            <SeasonArtworkAside>
              <SeasonArtworkPanel
                displayTitle={showTitle ?? movieTitle ?? currentFolderLabel}
                artworkRequest={
                  sharedSeasonIdentity
                    ? seasonArtworkRequest
                    : folderArtworkRequest
                }
                savedArtwork={item.artwork}
              />
              {hasTabs && (
                <div className="pt-4 md:hidden">
                  <StackedFolderSelects selects={folderSelects} />
                </div>
              )}
            </SeasonArtworkAside>
          )}
          {!shouldShowArtworkPanel && !hasTabs && (
            <aside
              data-immersive-aside
              data-nav-region="sidebar"
              className="min-w-0 overflow-x-hidden overscroll-y-none border-b px-4 py-3 md:border-r md:border-b-0 md:p-3"
            >
              <MobileFolderTreeToggle
                currentFolderLabel={currentFolderLabel}
                isOpen={isMobileFolderTreeOpen}
                onToggle={() =>
                  setIsMobileFolderTreeOpen(
                    (currentIsMobileFolderTreeOpen) =>
                      !currentIsMobileFolderTreeOpen
                  )
                }
              />
              <div
                className={cn(
                  "mt-2 max-h-[40svh] overflow-y-auto overscroll-y-none pr-1",
                  !isMobileFolderTreeOpen && "hidden",
                  "md:mt-0 md:block md:max-h-none md:overflow-visible md:pr-0"
                )}
              >
                <FolderTree
                  rootLabel={getItemTitle(item)}
                  folderPath={folderPath}
                  links={rootLinks}
                  onSelectRoot={() => {
                    selectRoot()
                    setIsMobileFolderTreeOpen(false)
                  }}
                  onSelectFolder={(link, path) => {
                    void openFolder(link, path)
                    setIsMobileFolderTreeOpen(false)
                  }}
                />
              </div>
            </aside>
          )}

          <div
            className={cn(
              "flex min-w-0 flex-col md:min-h-0",
              shouldShowArtworkPanel ? "max-md:shrink-0" : "min-h-0 flex-1"
            )}
          >
            {hasTabs && (
              <FolderTabs
                selects={folderSelects}
                isFirstLevelInHeader={shouldShowArtworkPanel}
              />
            )}
            <div
              data-immersive-content
              data-nav-region="list"
              ref={contentRef}
              className={cn(
                "min-h-0 flex-1 scroll-py-4",
                shouldShowArtworkPanel
                  ? "md:overflow-x-hidden md:overflow-y-auto md:overscroll-y-none"
                  : "overflow-x-hidden overflow-y-auto overscroll-y-none"
              )}
            >
              <ItemFailureNote target={item.url} />
              <ChunkedItems
                key={viewKey}
                items={sortedCurrentLinks}
                viewKey={viewKey}
                initialKey={nextEpisodeKey}
                chunkClassName="border-b last:border-b-0"
                getKey={getMediaNodeKey}
                renderItem={(link) => {
                  const linkKey = getMediaNodeKey(link)
                  const linkTarget = getMediaNodeTargetOrUndefined(link)
                  if (
                    linkTarget !== undefined &&
                    isMirrorResolvableMediaNode(link)
                  ) {
                    return (
                      <ResolvableContainerRow
                        key={linkKey}
                        item={item}
                        link={link}
                        actions={actions}

                        episodeStill={
                          isEpisodeListing &&
                          hasEpisodeMarker(link.label, parentFolderName)
                            ? {
                                parentFolderName,
                                show: listedShow,
                                titleDisplay,
                                stackOnMobile: Boolean(sharedSeasonIdentity),
                              }
                            : undefined
                        }
                        displayTitle={getFinderRowDisplayTitle(
                          link,
                          titleDisplay,
                          parentFolderName
                        )}
                        onRemove={() =>
                          actions.removeLinks?.(item.url, [linkKey])
                        }
                      />
                    )
                  }

                  return (
                    <FinderBrowserLinkRow
                      key={linkKey}
                      item={item}
                      link={link}
                      linkKey={linkKey}
                      actions={actions}
                      parentFolderName={parentFolderName}
                      show={listedShow}
                      isEpisodeListing={isEpisodeListing}
                      shouldStackEpisodeStill={
                        isEpisodeListing && sharedSeasonIdentity !== undefined
                      }
                      titleDisplay={titleDisplay}
                      displayTitle={
                        getMediaNodeInteractionState(link).isFolder
                          ? getFolderName(link.label, folderPath)
                          : getFinderRowDisplayTitle(
                              link,
                              titleDisplay,
                              parentFolderName
                            )
                      }
                      onActivateLink={openLink}
                      onPreloadLink={preloadLink}
                      onRefreshFolder={refreshFolder}
                    />
                  )
                }}
              />
              {currentLinks.length === 0 && (
                <p className="px-4 py-10 text-center text-sm text-muted-foreground">
                  This folder is empty.
                </p>
              )}
              {folderPath.length === 0 && isLinkIncomplete(item) && (
                <p className="border-t px-4 py-6 text-center text-sm text-muted-foreground">
                  This folder has more files than Lynvo could load.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>
    </RowSelectionContext>
  )
}

FinderBrowserLinkRow.displayName = "FinderBrowserLinkRow"
