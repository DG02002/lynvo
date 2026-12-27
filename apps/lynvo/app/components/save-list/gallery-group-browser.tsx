import type { MediaArtworkRequest } from "@lynvo/lynvo-plugin-server/artwork-contracts"
import { useMemo, useRef } from "react"

import { ExpandableFilename } from "~/components/expandable-filename"
import { LinkItemMenu } from "~/components/links/link-item-menu"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { toLinkViewModel } from "~/features/links/link-view-models"
import {
  getGalleryItemLabel,
  getMediaArtworkRequest,
  getMediaDisplayTitle,
  hasEpisodeMarker,
} from "~/features/links/media-artwork"
import type { GalleryGroup } from "~/features/links/media-artwork"
import { openPlayableAndMarkOpened } from "~/features/links/open-in-player"
import { getSavedLinkInteractionState } from "~/features/links/saved-link-interaction"
import { sortMediaEntries } from "~/features/links/sort-media-entries"
import type { LinkListItem } from "~/features/links/types"
import {
  getEpisodeCode,
  getWatchProgress,
} from "~/features/links/watch-progress"
import {
  openNavItem,
  useBackKey,
  useSpatialNavigation,
} from "~/hooks/use-spatial-navigation"
import { useCurrentTimeMs } from "~/lib/use-coarse-time-bucket"

import {
  getExtractionStatusInput,
  getExtractionStatusTitleSpec,
} from "./extraction-status-utils"
import {
  FinderArtworkDisplay,
  useFinderArtwork,
  useFinderEpisodeStill,
} from "./finder-media-artwork"
import { GalleryGroupMenu } from "./gallery-group-menu"
import {
  MediaListRow,
  MediaListRowMeta,
  getSaveListItemFallbackIcon,
  SaveListItemFallbackIcon,
  SaveListRowIcon,
} from "./media-list-row"
import { getShouldCenterMobileNewBadge } from "./new-badge"
import { PlayableExpiryBadge } from "./playable-expiry-badge"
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
import { useFolderTitleDisplay } from "./use-folder-title-display"

interface GalleryGroupItemRowProps {
  readonly item: LinkListItem
  readonly actions: LinkItemActions
  readonly isExtracting: boolean
  readonly currentTimeMs: number
  readonly onOpenItem: (itemUrl: string) => void
  readonly itemLabel: string
  readonly displayTitle: string
  readonly titleDisplay: FolderTitleDisplay
  readonly showYear: number | undefined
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
  displayTitle,
  titleDisplay,
  showYear,
  shouldShowRowArtwork,
  artworkSource,
}: GalleryGroupItemRowProps) => {
  const interactionState = getSavedLinkInteractionState(item, currentTimeMs)
  const { directLink, isDirectLinkExpired } = interactionState
  const extractionStatus = getExtractionStatusInput(item, isExtracting)
  const isExtractionVisual = extractionStatus !== "idle"
  const view = toLinkViewModel(item)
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
      showYear,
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
            sourceName={view.sourceName || view.pluginName || item.url}
            size={directLink?.size}
            itemCount={directLink ? undefined : view.extractedLinks.length}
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
      isOpened={directLink?.opened === true}
      shouldStackIconOnMobile={shouldShowRowArtwork}
    />
  )
}

interface GalleryItemEpisodeStillSource {
  readonly kind: "episode"
  readonly label: string
}

interface GalleryItemSeasonPosterSource {
  readonly kind: "season"
  readonly request: MediaArtworkRequest
}

type GalleryItemArtworkSource =
  | GalleryItemEpisodeStillSource
  | GalleryItemSeasonPosterSource
const getItemArtworkSource = (
  itemLabel: string
): GalleryItemArtworkSource | undefined => {
  if (hasEpisodeMarker(itemLabel)) {
    return { kind: "episode", label: itemLabel }
  }
  const request = getMediaArtworkRequest(itemLabel)
  return request?.mediaKind === "tv" && request.episodeNumber === undefined
    ? { kind: "season", request }
    : undefined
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
  const progress = useMemo(
    () =>
      canShowEpisodeNames
        ? getWatchProgress(
            sortedItemEntries.map(({ item, itemLabel }) => ({
              key: item.url,
              label: itemLabel,
              isWatched: !getSavedLinkInteractionState(item, currentTimeMs)
                .isNew,
            }))
          )
        : undefined,
    [canShowEpisodeNames, currentTimeMs, sortedItemEntries]
  )
  const nextEpisode = progress?.next
  const browserRef = useRef<HTMLElement>(null)
  useSpatialNavigation({
    containerRef: browserRef,
    viewKey: `group\n${group.key}`,
    initialKey: nextEpisode?.key,
  })
  useBackKey(onExit)

  return (
    <section
      ref={browserRef}
      className="flex h-svh flex-col overflow-hidden bg-background"
    >
      <ImmersiveBrowserHeader
        onNavigateBack={onExit}
        title={
          <div className="min-w-0 md:flex md:w-full md:items-center md:px-4 md:py-3">
            <h1
              aria-label={group.displayTitle}
              className="hidden w-full min-w-0 text-lg font-medium tracking-tight md:block"
            >
              <ExpandableFilename
                value={group.displayTitle}
                clampClassName="line-clamp-1"
                className="w-full"
              />
            </h1>
          </div>
        }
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
      <div className={GALLERY_GROUP_CONTENT_CLASS}>
        <SeasonArtworkAside as="div" className="md:block">
          <SeasonArtworkPanel
            displayTitle={group.displayTitle}
            artworkRequest={group.artworkRequest}
            progress={progress}
            nextEpisodeCode={nextEpisode && getEpisodeCode(nextEpisode.label)}
            onContinue={() =>
              nextEpisode && openNavItem(browserRef.current, nextEpisode.key)
            }
          />
        </SeasonArtworkAside>
        <div className="min-h-0 md:overflow-x-hidden md:overflow-y-auto md:overscroll-x-none md:overscroll-y-contain">
          <div className="stagger-children flex flex-col divide-y divide-border/70">
            {sortedItemEntries.map(({ item, itemLabel, artworkSource }) => {
              const displayTitle =
                groupTitleDisplay === "episode"
                  ? (getMediaDisplayTitle(itemLabel) ?? itemLabel)
                  : itemLabel

              return (
                <GalleryGroupItemRow
                  key={item.id ?? item.url}
                  item={item}
                  actions={actions}
                  isExtracting={extractingItems.has(item.url)}
                  currentTimeMs={currentTimeMs}
                  onOpenItem={onOpenItem}
                  itemLabel={itemLabel}
                  displayTitle={displayTitle}
                  titleDisplay={groupTitleDisplay}
                  showYear={group.artworkRequest?.year}
                  shouldShowRowArtwork={
                    group.artworkRequest?.mediaKind === "tv" &&
                    artworkSource !== undefined
                  }
                  artworkSource={artworkSource}
                />
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
