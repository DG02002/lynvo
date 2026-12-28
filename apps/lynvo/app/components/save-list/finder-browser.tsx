import { PlayIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { MediaArtworkRequest } from "@lynvo/lynvo-plugin-server/artwork-contracts"
import { useMemo, useRef, useState } from "react"
import type { ReactNode, RefObject } from "react"
import { collectConfidentDescendantIdentities } from "~shared/folder-media-identity"

import { CopyIcon } from "~/components/links/copy-icon"
import { LinkActionsDotMenu } from "~/components/links/link-actions-dot-menu"
import { LinkItemMenu } from "~/components/links/link-item-menu"
import { useCopyFeedback } from "~/components/links/use-copy-feedback"
import { PlayableExpiryBadge } from "~/components/save-list/playable-expiry-badge"
import { Button } from "~/components/ui/button"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import {
  getLinkViewItemMetadata,
  isLinkIncomplete,
} from "~/features/links/link-metadata-accessors"
import { isPlayableLinkFresh } from "~/features/links/link-playback-metadata"
import {
  getArtworkTitle,
  getEpisodeListingLabels,
  getItemPageShow,
  getListingContextName,
  getMediaDisplayTitle,
  getShowArtworkRequest,
  getShowFolderArtworkRequest,
  getShowFolderName,
  getSharedSeasonIdentity,
  hasEpisodeMarker,
  isEpisodeOnlyListing,
  isShowSeasonListing,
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
import { findNextUnwatched } from "~/features/links/watch-progress"
import {
  useBackKey,
  useSpatialNavigation,
} from "~/hooks/use-spatial-navigation"
import { copyText } from "~/lib/copy-text"
import { openInSpecificPlayer } from "~/lib/player-utils"
import type { PlayerDefinition } from "~/lib/player-utils"
import { useMinuteTimeBucket } from "~/lib/use-coarse-time-bucket"
import { cn } from "~/lib/utils"

import { BrowserTitle } from "./browser-title"
import { ChunkedItems } from "./chunked-items"
import {
  EpisodeStillSlot,
  FinderArtworkDisplay,
  useFinderCollectionArtworkRequest,
  useFinderEpisodeStill,
  useFinderMovieArtwork,
} from "./finder-media-artwork"
import { FolderTree, MobileFolderTreeToggle } from "./folder-tree"
import {
  MediaListRowMeta,
  MediaListRow,
  SaveListRowIcon,
} from "./media-list-row"
import { getShouldCenterMobileNewBadge } from "./new-badge"
import { ResolvableContainerRow } from "./resolvable-container-row"
import { RowSelectionContext, useListSelection } from "./row-selection"
import {
  getFolderIcon,
  getFolderVisualState,
  getItemTitle,
  getResolvableSourceName,
} from "./save-list-browser-model"
import { FolderTitleDisplayToggleButton } from "./save-list-header-controls"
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
  extractingItems: ReadonlySet<string>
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

const getStoredArtworkRequest = (
  item: LinkViewItem
): MediaArtworkRequest | undefined => {
  const { artwork } = getLinkViewItemMetadata(item)
  return (
    artwork && {
      mediaKind: artwork.mediaKind ?? "tv",
      title: artwork.title,
      providerId: artwork.providerId,
      year: artwork.year,
    }
  )
}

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
  extractingItems,
  onExit,
  contentRef,
}: FinderEmptyStateProps) => (
  <section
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
          isRefreshing={extractingItems.has(item.url)}
          triggerLook="media-row"
        />
      }
    />
    <div
      ref={contentRef}
      className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-x-hidden px-6 py-10 text-center"
    >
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
  readonly extractingItems: ReadonlySet<string>
  readonly parentFolderName?: string
  readonly show?: ListedShow
  readonly isEpisodeListing: boolean
  readonly shouldStackEpisodeStill: boolean
  readonly titleDisplay: FolderTitleDisplay
  readonly displayTitle: string
  readonly onActivate: () => void
  readonly onRefreshFolder: (linkKey: string, folderUrl: string) => void
}

const FinderBrowserLinkRow = ({
  item,
  link,
  linkKey,
  actions,
  extractingItems,
  parentFolderName,
  show,
  isEpisodeListing,
  shouldStackEpisodeStill,
  titleDisplay,
  displayTitle,
  onActivate,
  onRefreshFolder,
}: FinderBrowserLinkRowProps) => {
  const currentTimeMs = useMinuteTimeBucket()
  const linkTarget = getMediaNodeTargetOrUndefined(link)
  const copyLink = () => copyText(linkTarget ?? "")
  const copyFeedback = useCopyFeedback(copyLink)
  const { isFolder } = getMediaNodeInteractionState(link)
  const folderUrl =
    isFolder && link.mediaNodeKind !== "group" && !link.copyOnly
      ? linkTarget
      : undefined
  const isEpisodeRow =
    isEpisodeListing && hasEpisodeMarker(link.label, parentFolderName)
  const isExpired = !isFolder && !isPlayableLinkFresh(link, currentTimeMs)
  const isResolving =
    linkTarget !== undefined && extractingItems.has(linkTarget)
  const episodeStill = useFinderEpisodeStill(link.label, parentFolderName, {
    isEnabled: isEpisodeRow,
    show,
  })
  const rowDisplayTitle =
    isEpisodeRow && titleDisplay === "episode"
      ? episodeStill.episodeDisplayTitle
      : displayTitle
  const shouldStackIconOnMobile = shouldStackEpisodeStill && isEpisodeRow
  const shouldCenterMobileNewBadge = getShouldCenterMobileNewBadge(
    shouldStackIconOnMobile,
    titleDisplay
  )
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
      title={{ value: rowDisplayTitle }}
      titleExtractionStatus={isResolving ? { status: "waiting" } : undefined}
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
      newBadge={
        !link.opened && !isExpired
          ? {
              mobilePlacement: shouldCenterMobileNewBadge
                ? "centered"
                : "metadata",
            }
          : undefined
      }
      overlay={
        isResolving ? undefined : (
          <LinkActionsDotMenu
            itemLabel={link.label}
            onCopyLink={link.mediaNodeKind === "group" ? undefined : copyLink}
            onOpenInPlayer={openLinkInPlayer}
            onRefresh={
              folderUrl ? () => onRefreshFolder(linkKey, folderUrl) : undefined
            }
            isPlayable={!isFolder && !link.copyOnly}
            removeRequest={{
              label: isFolder ? "Remove folder" : "Remove file",
              copy: {
                title: isFolder ? "Remove this folder?" : "Remove this file?",
                description: REMOVAL_DESCRIPTION,
                confirmLabel: "Remove",
              },
              onRemove: () => actions.removeLinks?.(item.url, [linkKey]),
            }}
          />
        )
      }
      onActivate={
        link.copyOnly ? () => void copyFeedback.copyLink() : onActivate
      }
      isOpened={link.opened === true}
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
  const parentFolderName = getListingContextName(
    getItemTitle(item),
    folderPath.map((folderLevel) => folderLevel.label),
    currentLinks.map((link) => link.label)
  )
  const episodeListingLabels = getEpisodeListingLabels(
    currentLinks,
    parentFolderName
  )
  const isEpisodeListing =
    shouldShowRowPosters &&
    episodeListingLabels.length > 0 &&
    isEpisodeOnlyListing(episodeListingLabels, parentFolderName)
  const sharedSeasonIdentity = useMemo(
    () =>
      isEpisodeListing
        ? getSharedSeasonIdentity(
            episodeListingLabels,
            parentFolderName,
            getItemTitle(item)
          )
        : undefined,
    [episodeListingLabels, parentFolderName, isEpisodeListing, item]
  )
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
  const seasonArtworkRequest = useMemo<MediaArtworkRequest | undefined>(() => {
    if (!sharedSeasonIdentity) {
      return undefined
    }
    return (
      getStoredArtworkRequest(item) ?? {
        mediaKind: "tv",
        title: sharedSeasonIdentity.requestTitle,
        year: sharedSeasonIdentity.year,
        seasonNumber: sharedSeasonIdentity.seasonNumber,
      }
    )
  }, [item, sharedSeasonIdentity])
  const show = sharedSeasonIdentity ?? pageShow
  const { artwork } = useMediaArtworkLookup(
    show && (seasonArtworkRequest ?? showFolderArtworkRequest),
    item.artwork
  )
  const showTitles = show
    ? [show.requestTitle, artwork?.identity?.title ?? show.requestTitle]
    : []
  return {
    getFolderName: (label: string) =>
      getShowFolderName(
        label,
        showTitles,
        folderPath.map((folder) => folder.label)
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
    folderArtworkRequest,
    movieTitle: movieArtwork?.displayTitle,
  }
}

export const FinderBrowser = ({ item, onExit }: FinderBrowserProps) => {
  const { actions, extractingItems, shouldShowRowPosters } =
    useSaveListSession()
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
  } = useFinderBrowserState({ item, actions, onExit })
  const currentFolderLabel = folderPath.at(-1)?.label ?? getItemTitle(item)
  const {
    parentFolderName,
    isEpisodeListing,
    sharedSeasonIdentity,
    seasonArtworkRequest,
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
  const [titleDisplay, toggleTitleDisplay] = useFolderTitleDisplay(
    shouldShowRowPosters ? "episode" : "filename"
  )
  const currentTitleDisplay = isEpisodeListing ? titleDisplay : "filename"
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
  const browserRef = useRef<HTMLElement>(null)
  const viewKey = [item.url, ...folderPath.map((folder) => folder.id)].join(
    "\n"
  )
  useSpatialNavigation({
    containerRef: browserRef,
    viewKey,
    initialKey: nextEpisodeKey,
    isReady: rootLinks.length > 0,
  })
  const selection = useListSelection({
    viewKey,
    keys: sortedCurrentLinks.map(getMediaNodeKey),
    containerRef: browserRef,
  })
  const isSelecting = selection.selectedKeys !== undefined
  useBackKey(isSelecting ? selection.stop : navigateToParentFolder)

  if (rootLinks.length === 0) {
    return (
      <FinderEmptyState
        item={item}
        actions={actions}
        extractingItems={extractingItems}
        onExit={onExit}
        contentRef={contentRef}
      />
    )
  }

  const headerTitle = showTitle ?? movieTitle ?? getItemTitle(item)

  return (
    <RowSelectionContext value={selection}>
      <section
        ref={browserRef}
        className={cn(
          SAVE_LIST_BROWSER_LAYOUT_CLASS,
          "flex h-svh flex-col overflow-hidden bg-background"
        )}
      >
        {isSelecting ? (
          <SelectionHeader
            selection={selection}
            deleteDescription={REMOVAL_DESCRIPTION}
            onDelete={(keys) => actions.removeLinks?.(item.url, keys)}
          />
        ) : (
          <ImmersiveBrowserHeader
            onNavigateBack={navigateToParentFolder}
            title={<BrowserTitle title={headerTitle} />}
            center={
              isEpisodeListing ? (
                <div className="flex items-center justify-center px-1 md:px-0">
                  <FolderTitleDisplayToggleButton
                    titleDisplay={titleDisplay}
                    onToggle={toggleTitleDisplay}
                  />
                </div>
              ) : null
            }
            menu={
              <LinkItemMenu
                item={item}
                actions={actions}
                showRemove
                onRemoved={onExit}
                isRefreshing={extractingItems.has(item.url)}
                triggerLook="media-row"
              />
            }
          />
        )}

        <div
          className={
            shouldShowArtworkPanel
              ? GALLERY_GROUP_CONTENT_CLASS
              : FINDER_FOLDER_CONTENT_GRID_CLASS
          }
        >
          {shouldShowArtworkPanel ? (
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
            </SeasonArtworkAside>
          ) : (
            <aside className="min-w-0 overflow-x-hidden border-b px-4 py-3 md:border-r md:border-b-0 md:p-3">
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
                  "mt-2 max-h-[40svh] overflow-y-auto pr-1",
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
            ref={contentRef}
            className={cn(
              "min-h-0 overscroll-x-none",
              shouldShowArtworkPanel
                ? "md:overflow-x-hidden md:overflow-y-auto md:overscroll-y-contain"
                : "overflow-x-hidden overflow-y-auto overscroll-y-contain"
            )}
          >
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
                      isResolving={extractingItems.has(linkTarget)}
                      episodeStill={
                        isEpisodeListing &&
                        hasEpisodeMarker(link.label, parentFolderName)
                          ? {
                              parentFolderName,
                              show: seasonArtworkRequest,
                              titleDisplay: currentTitleDisplay,
                              stackOnMobile: Boolean(sharedSeasonIdentity),
                            }
                          : undefined
                      }
                      displayTitle={getFinderRowDisplayTitle(
                        link,
                        currentTitleDisplay,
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
                    extractingItems={extractingItems}
                    parentFolderName={parentFolderName}
                    show={seasonArtworkRequest}
                    isEpisodeListing={isEpisodeListing}
                    shouldStackEpisodeStill={
                      isEpisodeListing && sharedSeasonIdentity !== undefined
                    }
                    titleDisplay={currentTitleDisplay}
                    displayTitle={
                      getMediaNodeInteractionState(link).isFolder
                        ? getFolderName(link.label)
                        : getFinderRowDisplayTitle(
                            link,
                            currentTitleDisplay,
                            parentFolderName
                          )
                    }
                    onActivate={() => void openLink(link)}
                    onRefreshFolder={(key, url) => void refreshFolder(key, url)}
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
      </section>
    </RowSelectionContext>
  )
}
