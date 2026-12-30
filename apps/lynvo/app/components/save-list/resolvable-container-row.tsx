import {
  AlertCircleIcon,
  PackageSearchIcon,
  PlayIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { AnimatedStateIcon } from "~/components/animated-state-icon"
import { getExtractionWaitStatusInput } from "~/components/save-list/extraction-status-utils"
import {
  EpisodeStillSlot,
  FinderArtworkDisplay,
  useFinderEpisodeStill,
} from "~/components/save-list/finder-media-artwork"
import {
  MediaListRow,
  MediaListRowMeta,
  SaveListRowIcon,
} from "~/components/save-list/media-list-row"
import { ResolvableLinkMenu } from "~/components/save-list/resolvable-link-menu"
import { useWasLinkClicked } from "~/features/links/clicked-links"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import type { ListedShow } from "~/features/links/media-artwork"
import {
  getMediaNodeKey,
  getMediaNodeTarget,
} from "~/features/links/media-node-interaction"
import { openPlayableAndMarkOpened } from "~/features/links/open-in-player"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"
import { useIsExtracting } from "~/features/links/use-link-actions"
import { openInSpecificPlayer } from "~/lib/player-utils"

import { getResolvableSourceName } from "./save-list-browser-model"
import { useResolvableContainerState } from "./use-resolvable-container-state"

interface ResolvableContainerEpisodeStill {
  readonly parentFolderName?: string
  readonly show?: ListedShow
  readonly titleDisplay: "episode" | "filename"
  readonly stackOnMobile: boolean
}

interface ResolvableContainerRowProps {
  readonly item: LinkViewItem
  readonly link: ExtractedLink
  readonly actions: LinkItemActions

  readonly onRemove: () => void
  readonly rowKey?: string
  readonly episodeStill?: ResolvableContainerEpisodeStill
  readonly displayTitle?: string
}

const getContainerIcon = (hasServers: boolean, didFail: boolean) => {
  if (didFail) {
    return { stateKey: "failed", icon: AlertCircleIcon }
  }
  return hasServers
    ? { stateKey: "ready", icon: PlayIcon }
    : { stateKey: "search", icon: PackageSearchIcon }
}

const getResolutionState = (
  isResolving: boolean,
  didFail: boolean,
  hasServers: boolean
) => {
  if (isResolving) {
    return "resolving"
  }
  if (didFail) {
    return "failed"
  }
  return hasServers ? "resolved" : "unresolved"
}

export const ResolvableContainerRow = ({
  item,
  link,
  actions,
  onRemove,
  rowKey = getMediaNodeKey(link),
  episodeStill,
  displayTitle,
}: ResolvableContainerRowProps) => {
  const episodePresentation = useFinderEpisodeStill(
    link.label,
    episodeStill?.parentFolderName,
    {
      isEnabled: episodeStill !== undefined,
      show: episodeStill?.show,
    }
  )
  const rowDisplayTitle =
    episodeStill?.titleDisplay === "episode"
      ? episodePresentation.episodeDisplayTitle
      : (displayTitle ?? link.label)
  const shouldStackIconOnMobile = episodeStill?.stackOnMobile === true
  const linkTarget = getMediaNodeTarget(link)
  const extracting = useIsExtracting(linkTarget)
  const {
    servers,
    failure,
    isResolving: isStateResolving,
    openLink,
    openServer,
    refreshLink,
  } = useResolvableContainerState({
    item,
    link,
    actions,
    isResolving: extracting,
    onPlay: (server, player) =>
      void openPlayableAndMarkOpened({
        actions,
        itemUrl: item.url,
        playableLink: server,
        markOpenedLink: link,
        open: () =>
          player
            ? openInSpecificPlayer(
                { url: getMediaNodeTarget(server), title: link.label },
                player
              )
            : actions.play({ ...server, label: link.label }),
        shouldBlameSource: true,
      }),
  })
  const isClicked = useWasLinkClicked(linkTarget)
  const didResolutionFail = failure !== undefined
  const shouldShowResolving = extracting || isStateResolving
  const { stateKey: containerIconStateKey, icon: containerIconDefinition } =
    getContainerIcon(servers.length > 0, didResolutionFail)
  const containerIcon = shouldShowResolving ? (
    <span
      aria-label={`Loading playable links for ${link.label}…`}
      className="loading-skeleton-pulse inline-flex"
      role="status"
    >
      <HugeiconsIcon icon={PackageSearchIcon} className="size-6" />
    </span>
  ) : (
    <AnimatedStateIcon stateKey={containerIconStateKey}>
      <HugeiconsIcon icon={containerIconDefinition} className="size-6" />
    </AnimatedStateIcon>
  )
  return (
    <div className="flex flex-col border-b last:border-b-0">
      <MediaListRow
        navKey={rowKey}
        wrapperClassName="border-b-0"
        shouldStackIconOnMobile={shouldStackIconOnMobile}
        isOpened={link.opened === true}
        isClicked={isClicked}
        label={rowDisplayTitle}
        buttonDataAttributes={{
          "data-resolution-state": getResolutionState(
            shouldShowResolving,
            didResolutionFail,
            servers.length > 0
          ),
        }}
        icon={
          episodeStill ? (
            <EpisodeStillSlot
              stackOnMobile={episodeStill.stackOnMobile}
              mobileFallback={
                <SaveListRowIcon>{containerIcon}</SaveListRowIcon>
              }
            >
              <FinderArtworkDisplay
                label={link.label}
                fallbackIcon={containerIcon}
                isResolving={shouldShowResolving}
                isDimmed={false}
                isWatched={link.opened === true}
                imagePath={episodePresentation.imagePath}
                imageType={episodePresentation.imageType}
                isLookupPending={episodePresentation.isLookupPending}
                hasNoEpisodeStill={
                  !didResolutionFail && episodePresentation.hasNoEpisodeStill
                }
              />
            </EpisodeStillSlot>
          ) : (
            <SaveListRowIcon>{containerIcon}</SaveListRowIcon>
          )
        }
        title={{
          value: rowDisplayTitle,
          isEpisodeName: episodeStill?.titleDisplay === "episode",
        }}
        titleExtractionStatus={{
          status: getExtractionWaitStatusInput(
            shouldShowResolving,
            didResolutionFail
          ),
          fallbackLabel: shouldShowResolving ? undefined : failure?.message,
        }}
        meta={
          <MediaListRowMeta
            sourceName={getResolvableSourceName(link, item)}
            size={link.size}
          />
        }
        isNew={!link.opened}
        renderMenu={(menu) => (
          <ResolvableLinkMenu
            menu={menu}
            itemLabel={link.label}
            link={link}
            sourceUrl={item.url}
            servers={servers}
            serverFailures={failure?.servers}
            onOpenServer={openServer}
            onOpenInPlayer={openLink}
            onRefresh={refreshLink}
            onRemove={onRemove}
          />
        )}
        onActivate={() => openLink()}
      />
    </div>
  )
}
