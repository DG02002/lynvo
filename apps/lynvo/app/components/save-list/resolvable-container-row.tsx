import {
  AlertCircleIcon,
  PackageIcon,
  PackageOpenIcon,
  PackageSearchIcon,
  PlayIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"

import { AnimatedStateIcon } from "~/components/animated-state-icon"
import { CopyIcon } from "~/components/links/copy-icon"
import { LinkActionsDotMenu } from "~/components/links/link-actions-dot-menu"
import { useCopyFeedback } from "~/components/links/use-copy-feedback"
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
import {
  clearLinkFailure,
  reportLinkFailure,
  useLinkFailure,
} from "~/features/links/link-failures"
import type { LinkFailure } from "~/features/links/link-failures"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { isPlayableLinkFresh } from "~/features/links/link-playback-metadata"
import type { ListedShow } from "~/features/links/media-artwork"
import {
  getMediaNodeKey,
  getMediaNodeTarget,
  isMirrorResolvableMediaNode,
} from "~/features/links/media-node-interaction"
import { openPlayableAndMarkOpened } from "~/features/links/open-in-player"
import {
  describeServerProblem,
  getSinglePlayableMirror,
  isMirrorAvailable,
  isPlayableHttpLink,
  pickServer,
} from "~/features/links/server-pick"
import { sortMediaNodes } from "~/features/links/sort-media-entries"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"
import { useIsExtracting } from "~/features/links/use-link-actions"
import { copyText } from "~/lib/copy-text"
import { joinNavKey, PREPARE_NEXT_EVENT } from "~/lib/navigation-keys"
import { openInSpecificPlayer } from "~/lib/player-utils"
import type { PlayerDefinition } from "~/lib/player-utils"
import { cn } from "~/lib/utils"

import {
  MEDIA_LIST_CHILD_ROW_HOVER_TINT_CLASS,
  MEDIA_LIST_EXPANDED_CHILDREN_TINT_CLASS,
  MEDIA_LIST_FAILED_CHILDREN_TINT_CLASS,
} from "./media-list-row-constants"
import { useRowSelection } from "./row-selection"
import { getResolvableSourceName } from "./save-list-browser-model"
import { useResolvableContainerState } from "./use-resolvable-container-state"

interface ResolvedMirrorRowsProps {
  readonly parentNavKey: string

  readonly mirrors: ReadonlyArray<ExtractedLink>
  readonly sourceLink: ExtractedLink
  readonly itemUrl: string
  readonly actions: LinkItemActions
  readonly failure?: LinkFailure
}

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

const MIRROR_RESOLUTION_FAILED_MESSAGE =
  "Playable links couldn’t be loaded. Try again."

const resolvePlayableMirrorUrl = async (
  actions: LinkItemActions,
  itemUrl: string,
  mirrorTarget: string
): Promise<string> => {
  const links = await actions.expandMirror(itemUrl, mirrorTarget)
  const playable = links?.filter(isMirrorAvailable).find(isPlayableHttpLink)
  if (!playable?.url) {
    throw new Error("Couldn’t find a playable link.")
  }
  return playable.url
}

const resolveUnresolvedMirror = async (
  actions: LinkItemActions,
  itemUrl: string,
  mirrorTarget: string
): Promise<Array<ExtractedLink>> => {
  const links = await actions.expandMirror(itemUrl, mirrorTarget)
  const loadedLinks = links?.filter((link) => isPlayableLinkFresh(link)) ?? []
  if (loadedLinks.length === 0) {
    throw new Error(MIRROR_RESOLUTION_FAILED_MESSAGE)
  }
  return loadedLinks
}

const getResolvedMirrorIcon = (mirror: ExtractedLink) => {
  if (isMirrorResolvableMediaNode(mirror)) {
    return PackageSearchIcon
  }

  return PlayIcon
}

interface ResolvedMirrorRowProps {
  readonly parentNavKey: string

  readonly mirror: ExtractedLink
  readonly sourceLink: ExtractedLink
  readonly itemUrl: string
  readonly actions: LinkItemActions
  readonly knownProblem?: string
}

const ResolvedMirrorRow = ({
  parentNavKey,
  mirror,
  sourceLink,
  itemUrl,
  actions,
  knownProblem,
}: ResolvedMirrorRowProps) => {
  const mirrorTarget = getMediaNodeTarget(mirror)
  const isUnresolved = isMirrorResolvableMediaNode(mirror)
  const [nestedMirrors, setNestedMirrors] =
    useState<ReadonlyArray<ExtractedLink> | null>(null)
  const [isResolving, setIsResolving] = useState(false)
  const isResolvingRef = useRef(false)
  const copyFeedback = useCopyFeedback(() => copyText(mirrorTarget))
  const problem = useLinkFailure(mirrorTarget)?.message ?? knownProblem

  const runWhileResolving = async (task: () => Promise<void>) => {
    if (isResolvingRef.current) {
      return
    }
    isResolvingRef.current = true
    setIsResolving(true)
    try {
      await task()
    } catch (error) {
      reportLinkFailure(mirrorTarget, {
        message:
          error instanceof Error
            ? error.message
            : MIRROR_RESOLUTION_FAILED_MESSAGE,
      })
    } finally {
      isResolvingRef.current = false
      setIsResolving(false)
    }
  }
  const play = (playable: ExtractedLink) =>
    openPlayableAndMarkOpened({
      actions,
      itemUrl,
      playableLink: playable,
      markOpenedLink: sourceLink,
      open: () => actions.play({ ...playable, label: sourceLink.label }),
    })
  const playIfWorking = () =>
    runWhileResolving(async () => {
      const pick = await pickServer([mirror].filter(isPlayableHttpLink))
      if (pick.kind === "picked") {
        clearLinkFailure(mirrorTarget)
        clearLinkFailure(getMediaNodeTarget(sourceLink))
        await play(pick.server)
      }
    })
  const openResolvedMirror = (
    open: (
      playable: ExtractedLink
    ) => PlaybackHandoffResult | Promise<PlaybackHandoffResult>
  ) =>
    runWhileResolving(async () => {
      const loadedLinks = await resolveUnresolvedMirror(
        actions,
        itemUrl,
        mirrorTarget
      )
      clearLinkFailure(mirrorTarget)
      const singleLink = getSinglePlayableMirror(loadedLinks)
      if (!singleLink) {
        setNestedMirrors(loadedLinks)
        return
      }
      await openPlayableAndMarkOpened({
        actions,
        itemUrl,
        playableLink: singleLink,
        markOpenedLink: sourceLink,
        open: () => open(singleLink),
      })
    })

  const handleActivate = () => {
    if (mirror.copyOnly) {
      void copyFeedback.copyLink()
      return
    }
    if (!isUnresolved) {
      void (problem ? playIfWorking() : play(mirror))
      return
    }
    if (nestedMirrors) {
      setNestedMirrors(null)
      return
    }
    void openResolvedMirror((playable) =>
      actions.play({ ...playable, label: sourceLink.label })
    )
  }

  const handleOpenInPlayer = (player: PlayerDefinition) => {
    if (isUnresolved) {
      void openResolvedMirror((playable) =>
        openInSpecificPlayer(
          { url: getMediaNodeTarget(playable), title: sourceLink.label },
          player
        )
      )
      return
    }
    void openPlayableAndMarkOpened({
      actions,
      itemUrl,
      playableLink: mirror,
      markOpenedLink: sourceLink,
      open: () =>
        openInSpecificPlayer(
          { url: mirrorTarget, title: sourceLink.label },
          player
        ),
    })
  }

  const idleIcon = mirror.copyOnly ? (
    <CopyIcon isCopied={copyFeedback.isCopied} className="size-6" />
  ) : (
    <HugeiconsIcon icon={getResolvedMirrorIcon(mirror)} className="size-6" />
  )
  const mirrorIcon = isResolving ? (
    <span
      aria-label={`Loading playable links for ${mirror.label}…`}
      className="loading-skeleton-pulse inline-flex"
      role="status"
    >
      <HugeiconsIcon icon={PackageSearchIcon} className="size-6" />
    </span>
  ) : (
    idleIcon
  )

  return (
    <div className="relative flex flex-col">
      <div className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute start-9 top-1/2 z-10 h-0.5 w-3 -translate-y-1/2 bg-link md:start-11"
          data-container-connector
        />
        <MediaListRow
          wrapperClassName="border-b-0 ps-12 md:ps-14"
          buttonClassName={MEDIA_LIST_CHILD_ROW_HOVER_TINT_CLASS}
          contentClassName="min-h-20 py-4"
          navKey={joinNavKey(parentNavKey, getMediaNodeKey(mirror))}
          label={mirror.label}
          icon={<SaveListRowIcon>{mirrorIcon}</SaveListRowIcon>}
          titleExtractionStatus={{
            status: getExtractionWaitStatusInput(
              isResolving,
              problem !== undefined
            ),
            fallbackLabel: isResolving ? undefined : problem,
          }}
          title={{ value: mirror.label }}
          renderMenu={(menu) => (
            <LinkActionsDotMenu
              menu={menu}
              itemLabel={mirror.label}
              isPlayable={!mirror.copyOnly}
              onCopyLink={() => copyText(mirrorTarget)}
              resolveCopyLink={
                isUnresolved
                  ? () =>
                      resolvePlayableMirrorUrl(actions, itemUrl, mirrorTarget)
                  : undefined
              }
              onOpenInPlayer={handleOpenInPlayer}
            />
          )}
          onActivate={handleActivate}
        />
      </div>
      {nestedMirrors && (
        <div className="ms-12 md:ms-14">
          <ResolvedMirrorRows
            parentNavKey={joinNavKey(parentNavKey, getMediaNodeKey(mirror))}
            mirrors={nestedMirrors}
            sourceLink={sourceLink}
            itemUrl={itemUrl}
            actions={actions}
          />
        </div>
      )}
    </div>
  )
}

const ResolvedMirrorRows = ({
  parentNavKey,
  mirrors,
  sourceLink,
  itemUrl,
  actions,
  failure,
}: ResolvedMirrorRowsProps) => {
  const hasServerOrder = mirrors.some(({ autoPick }) => autoPick !== undefined)
  const getKnownProblem = ({ url, status }: ExtractedLink) => {
    const known = failure?.problems.find((problem) => problem.url === url)
    return known || status === "down"
      ? describeServerProblem(known?.code)
      : undefined
  }
  return (
    <div
      className={cn(
        "relative flex flex-col divide-y divide-border/50 border-t border-border/70",
        failure
          ? MEDIA_LIST_FAILED_CHILDREN_TINT_CLASS
          : MEDIA_LIST_EXPANDED_CHILDREN_TINT_CLASS
      )}
      data-container-children
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 start-9 z-10 w-0.5 bg-link md:start-11"
        data-container-connector
      />
      {(hasServerOrder ? mirrors : sortMediaNodes(mirrors)).map((mirror) => (
        <ResolvedMirrorRow
          parentNavKey={parentNavKey}
          key={getMediaNodeKey(mirror)}
          mirror={mirror}
          sourceLink={sourceLink}
          itemUrl={itemUrl}
          actions={actions}
          knownProblem={getKnownProblem(mirror)}
        />
      ))}
    </div>
  )
}

const PREFETCH_DELAY_MS = 200

const useMirrorPrefetch = (prefetch: () => void) => {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const row = ref.current
    row?.addEventListener(PREPARE_NEXT_EVENT, prefetch)
    return () => row?.removeEventListener(PREPARE_NEXT_EVENT, prefetch)
  }, [prefetch])
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const cancel = () => clearTimeout(timer.current)
  useEffect(() => () => clearTimeout(timer.current), [])
  const schedule = () => {
    cancel()
    timer.current = setTimeout(prefetch, PREFETCH_DELAY_MS)
  }
  return {
    ref,
    onFocus: schedule,
    onBlur: cancel,
    onPointerEnter: schedule,
    onPointerLeave: cancel,
  }
}

const getResolvableContainerIconState = (
  hasMirrors: boolean,
  isExpanded: boolean,
  didResolutionFail: boolean
) => {
  if (didResolutionFail && !isExpanded) {
    return { stateKey: "failed", icon: AlertCircleIcon }
  }

  if (!hasMirrors) {
    return { stateKey: "search", icon: PackageSearchIcon }
  }

  if (isExpanded) {
    return { stateKey: "open", icon: PackageOpenIcon }
  }

  return { stateKey: "closed", icon: PackageIcon }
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
  const isSelecting = useRowSelection()?.selectedKeys !== undefined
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
    mirrors,
    isExpanded,
    failure,
    displaySize,
    resolutionState: resolvedState,
    isResolving: isStateResolving,
    openLink,
    refreshLink,
  } = useResolvableContainerState({
    rowKey,
    item,
    link,
    actions,
    isResolving: extracting,
    onPlay: (mirror) =>
      void openPlayableAndMarkOpened({
        actions,
        itemUrl: item.url,
        playableLink: mirror,
        markOpenedLink: link,
        open: () => actions.play({ ...mirror, label: link.label }),
        shouldBlameSource: true,
      }),
  })
  const didResolutionFail = failure !== undefined
  const prefetchHandlers = useMirrorPrefetch(() =>
    actions.prefetchMirror?.(item.url, linkTarget)
  )
  const shouldShowResolving = extracting || isStateResolving
  const resolutionState = shouldShowResolving ? "resolving" : resolvedState
  const { stateKey: containerIconStateKey, icon: containerIconDefinition } =
    getResolvableContainerIconState(
      mirrors.length > 0,
      isExpanded,
      didResolutionFail
    )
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
    <div
      data-expanded-row={isExpanded ? rowKey : undefined}
      data-prefetch-row=""
      {...prefetchHandlers}
      className="flex flex-col border-b last:border-b-0"
    >
      <MediaListRow
        navKey={rowKey}
        wrapperClassName="border-b-0"
        shouldStackIconOnMobile={shouldStackIconOnMobile}
        isOpened={link.opened === true}
        label={rowDisplayTitle}
        isExpanded={isExpanded && mirrors.length > 0}
        buttonDataAttributes={{
          "data-resolution-state": resolutionState,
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
            size={displaySize}
          />
        }
        isNew={!link.opened}
        renderMenu={(menu) => (
          <ResolvableLinkMenu
            menu={menu}
            itemLabel={link.label}
            onCopyLink={() => copyText(linkTarget)}
            onRefresh={refreshLink}
            onRemove={onRemove}
          />
        )}
        onActivate={openLink}
      />
      {mirrors.length > 0 && isExpanded && !isSelecting && (
        <ResolvedMirrorRows
          parentNavKey={rowKey}
          mirrors={mirrors}
          sourceLink={link}
          itemUrl={item.url}
          actions={actions}
          failure={failure}
        />
      )}
    </div>
  )
}
