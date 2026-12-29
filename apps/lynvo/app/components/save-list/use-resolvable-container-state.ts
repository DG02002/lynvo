import { useEffect, useLayoutEffect, useRef, useState } from "react"

import type { LinkItemActions } from "~/features/links/link-item-actions"
import { getLinkViewItemMetadata } from "~/features/links/link-metadata-accessors"
import {
  isPlayableLinkFresh,
  keepFreshMirrors,
} from "~/features/links/link-playback-metadata"
import {
  getMediaNodeInteractionState,
  getMediaNodeTarget,
} from "~/features/links/media-node-interaction"
import {
  forgetPick,
  getRememberedPick,
  pickServer,
} from "~/features/links/server-pick"
import type { ServerPick } from "~/features/links/server-pick"
import type {
  ExtractedLink,
  LinkMetadata,
  LinkViewItem,
} from "~/features/links/types"
import { BACK_DISMISS_PRIORITY, useBackDismiss } from "~/hooks/use-back-dismiss"
import { wasExpanded } from "~/lib/last-place"
import { getPlayerPreferences } from "~/lib/player-utils"

interface UseResolvableContainerStateOptions {
  rowKey?: string
  item: LinkViewItem
  link: ExtractedLink
  actions: LinkItemActions
  isResolving: boolean
  onPlay: (mirror: ExtractedLink, onProblem: () => void) => void
}

const getResolvableContainerState = (
  didResolutionFail: boolean,
  hasMirrors: boolean,
  isExpanded: boolean
) => {
  if (didResolutionFail) {
    return "failed"
  }

  if (hasMirrors) {
    if (isExpanded) {
      return "expanded"
    }

    return "collapsed"
  }

  return "unresolved"
}

export const isMirrorAvailable = (mirror: ExtractedLink): boolean =>
  mirror.status !== "down" && isPlayableLinkFresh(mirror)

export const isPlayableHttpLink = (link: ExtractedLink): boolean =>
  getMediaNodeInteractionState(link).kind === "playable" &&
  link.url !== undefined &&
  /^https?:\/\//i.test(link.url)

export const getSinglePlayableMirror = (
  mirrors: ReadonlyArray<ExtractedLink>
): ExtractedLink | undefined => {
  const [first, ...others] = mirrors.filter(isMirrorAvailable)
  return first && others.length === 0 && isPlayableHttpLink(first)
    ? first
    : undefined
}

const EMPTY_MIRRORS: Array<ExtractedLink> = []

const useLatestRef = <Value>(value: Value) => {
  const ref = useRef(value)
  useLayoutEffect(() => {
    ref.current = value
  }, [value])
  return ref
}

const useIsMountedRef = () => {
  const ref = useRef(true)
  useEffect(() => {
    ref.current = true
    return () => {
      ref.current = false
    }
  }, [])
  return ref
}

const useExpansion = (rowKey?: string) => {
  const [isExpanded, setIsExpanded] = useState(() =>
    Boolean(rowKey && wasExpanded(rowKey))
  )
  useBackDismiss(
    isExpanded,
    () => setIsExpanded(false),
    BACK_DISMISS_PRIORITY.expandedRow
  )
  return { isExpanded, setIsExpanded, showServers: () => setIsExpanded(true) }
}

export const useResolvableContainerState = ({
  rowKey,
  item,
  link,
  actions,
  isResolving: isExternallyResolving,
  onPlay,
}: UseResolvableContainerStateOptions) => {
  const metadata = getLinkViewItemMetadata(item)
  const savedMirrors =
    metadata.playback.resolvedMirrors?.[getMediaNodeTarget(link)] ??
    EMPTY_MIRRORS
  const [mirrorOverride, setMirrorOverride] = useState<{
    savedMirrorsAtCapture: Array<ExtractedLink>
    mirrors: Array<ExtractedLink>
  } | null>(null)
  const mirrors =
    mirrorOverride?.savedMirrorsAtCapture === savedMirrors
      ? mirrorOverride.mirrors
      : keepFreshMirrors(savedMirrors)
  const { isExpanded, setIsExpanded, showServers } = useExpansion(rowKey)
  const [resolutionFailureMetadata, setResolutionFailureMetadata] =
    useState<LinkMetadata | null>(null)
  const [isResolving, setIsResolving] = useState(false)
  const [failedPick, setFailedPick] = useState<Exclude<
    ServerPick,
    { kind: "picked" }
  > | null>(null)
  const isMountedRef = useIsMountedRef()
  const localResolveInFlight = useRef(false)
  const currentMetadata = useLatestRef(metadata)
  const didResolutionFail = resolutionFailureMetadata === metadata
  const isResolveInFlight = () =>
    isExternallyResolving || localResolveInFlight.current

  const markResolutionFailed = () => {
    if (currentMetadata.current !== metadata) {
      return
    }

    setIsExpanded(false)
    setResolutionFailureMetadata(metadata)
  }

  const loadMirrors = async (
    bypassCache: boolean
  ): Promise<Array<ExtractedLink>> => {
    const resolvedLinks = await actions.expandMirror(
      item.url,
      getMediaNodeTarget(link),
      { bypassCache }
    )
    const loadedMirrors =
      resolvedLinks?.filter((mirror) => isPlayableLinkFresh(mirror)) ?? []
    if (currentMetadata.current === metadata) {
      setMirrorOverride({
        savedMirrorsAtCapture: savedMirrors,
        mirrors: loadedMirrors,
      })
    }
    if (!loadedMirrors.length) {
      markResolutionFailed()
    }
    return loadedMirrors
  }

  const playBestMirror = async (
    candidates: ReadonlyArray<ExtractedLink>,
    canReload: boolean
  ): Promise<void> => {
    if (candidates.length === 0) {
      return
    }
    const singleMirror = getSinglePlayableMirror(candidates)
    if (singleMirror) {
      onPlay(singleMirror, showServers)
      return
    }
    const pick = getPlayerPreferences().autoPickServer
      ? await pickServer(candidates)
      : undefined
    if (!isMountedRef.current) {
      return
    }
    if (!pick) {
      showServers()
      return
    }
    if (pick.kind === "picked") {
      onPlay(pick.server, showServers)
      return
    }
    if (pick.kind === "none" && canReload) {
      await playBestMirror(await loadMirrors(true), false)
      return
    }
    setFailedPick(pick)
    showServers()
  }

  const resolveLink = async ({
    bypassCache = false,
    shouldPlay = false,
  } = {}) => {
    if (isResolveInFlight()) {
      return
    }

    localResolveInFlight.current = true
    setResolutionFailureMetadata(null)
    setFailedPick(null)
    setIsResolving(true)
    try {
      const loadedMirrors = await loadMirrors(bypassCache)
      if (shouldPlay) {
        await playBestMirror(loadedMirrors, mirrors.length > 0)
      } else if (loadedMirrors.length > 0) {
        showServers()
      }
    } catch (error) {
      console.error("Failed to resolve playable links", error)
      markResolutionFailed()
    } finally {
      localResolveInFlight.current = false
      setIsResolving(false)
    }
  }

  const openLink = () => {
    const pick = getPlayerPreferences().autoPickServer
      ? getRememberedPick(mirrors)
      : undefined
    const knownServer =
      pick?.kind === "picked" ? pick.server : getSinglePlayableMirror(mirrors)
    if (knownServer) {
      onPlay(knownServer, showServers)
      return
    }
    if (mirrors.length && isExpanded) {
      setIsExpanded(false)
      return
    }
    if (mirrors.length && !getPlayerPreferences().autoPickServer) {
      setIsExpanded(true)
      return
    }
    void resolveLink({ shouldPlay: true })
  }

  const refreshLink = () => {
    if (!isResolveInFlight()) {
      forgetPick(mirrors)
      setMirrorOverride({ savedMirrorsAtCapture: savedMirrors, mirrors: [] })
      void resolveLink({ bypassCache: true })
    }
  }

  return {
    mirrors,
    isExpanded,
    didResolutionFail,
    failedPick,
    isResolving,
    displaySize: link.size,
    resolutionState: getResolvableContainerState(
      didResolutionFail,
      mirrors.length > 0,
      isExpanded
    ),
    openLink,
    refreshLink,
  }
}
