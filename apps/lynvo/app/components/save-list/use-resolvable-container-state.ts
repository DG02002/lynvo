import { useEffect, useRef, useState } from "react"

import {
  clearLinkFailure,
  isTooSoonToRetry,
  reportLinkFailure,
  useLinkFailure,
} from "~/features/links/link-failures"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { getLinkViewItemMetadata } from "~/features/links/link-metadata-accessors"
import {
  isPlayableLinkFresh,
  keepFreshMirrors,
} from "~/features/links/link-playback-metadata"
import { getMediaNodeTarget } from "~/features/links/media-node-interaction"
import {
  describeFailedPick,
  forgetServers,
  getRememberedServer,
  getServersToTry,
  pickServer,
} from "~/features/links/server-pick"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"
import { BACK_DISMISS_PRIORITY, useBackDismiss } from "~/hooks/use-back-dismiss"
import { wasExpanded } from "~/lib/last-place"
import { getPlayerPreferences } from "~/lib/player-utils"

interface UseResolvableContainerStateOptions {
  rowKey?: string
  item: LinkViewItem
  link: ExtractedLink
  actions: LinkItemActions
  isResolving: boolean
  onPlay: (mirror: ExtractedLink) => void
}

const NO_LINKS_MESSAGE = "This file has no links that can be played."
const LOAD_FAILED_MESSAGE = "Playable links couldn’t be loaded. Try again."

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

const EMPTY_MIRRORS: Array<ExtractedLink> = []

const getServers = (mirrors: ReadonlyArray<ExtractedLink>) =>
  getServersToTry(mirrors, getPlayerPreferences().autoPickServer)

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
  return { isExpanded, setIsExpanded }
}

const useMirrors = (item: LinkViewItem, target: string) => {
  const savedMirrors =
    getLinkViewItemMetadata(item).playback.resolvedMirrors?.[target] ??
    EMPTY_MIRRORS
  const [override, setOverride] = useState<{
    savedMirrorsAtCapture: Array<ExtractedLink>
    mirrors: Array<ExtractedLink>
  } | null>(null)
  return {
    mirrors:
      override?.savedMirrorsAtCapture === savedMirrors
        ? override.mirrors
        : keepFreshMirrors(savedMirrors),
    setMirrors: (mirrors: Array<ExtractedLink>) =>
      setOverride({ savedMirrorsAtCapture: savedMirrors, mirrors }),
  }
}

export const useResolvableContainerState = ({
  rowKey,
  item,
  link,
  actions,
  isResolving: isExternallyResolving,
  onPlay,
}: UseResolvableContainerStateOptions) => {
  const target = getMediaNodeTarget(link)
  const { mirrors, setMirrors } = useMirrors(item, target)
  const { isExpanded, setIsExpanded } = useExpansion(rowKey)
  const failure = useLinkFailure(target)
  const [isResolving, setIsResolving] = useState(false)
  const isMountedRef = useIsMountedRef()
  const localResolveInFlight = useRef(false)

  const loadMirrors = async (
    bypassCache: boolean
  ): Promise<Array<ExtractedLink>> => {
    const resolvedLinks = await actions.expandMirror(item.url, target, {
      bypassCache,
    })
    if (!resolvedLinks) {
      throw new Error(LOAD_FAILED_MESSAGE)
    }
    const loadedMirrors = resolvedLinks.filter((mirror) =>
      isPlayableLinkFresh(mirror)
    )
    if (loadedMirrors.length === 0) {
      throw new Error(NO_LINKS_MESSAGE)
    }
    setMirrors(loadedMirrors)
    return loadedMirrors
  }

  const showServers = () => {
    clearLinkFailure(target)
    setIsExpanded(true)
  }

  const playBestMirror = async (
    candidates: ReadonlyArray<ExtractedLink>,
    canReload: boolean
  ): Promise<void> => {
    const servers = getServers(candidates)
    if (servers.length === 0) {
      showServers()
      return
    }
    const pick = await pickServer(servers)
    if (pick.kind === "none" && canReload) {
      await playBestMirror(await loadMirrors(true), false)
      return
    }
    if (pick.kind !== "picked") {
      reportLinkFailure(target, {
        message: describeFailedPick(pick, candidates),
        problems: pick.kind === "none" ? pick.problems : [],
      })
      return
    }
    clearLinkFailure(target)
    if (isMountedRef.current) {
      onPlay(pick.server)
    }
  }

  const resolveLink = async ({
    bypassCache = false,
    shouldPlay = false,
  } = {}) => {
    if (isExternallyResolving || localResolveInFlight.current) {
      return
    }

    localResolveInFlight.current = true
    setIsResolving(true)
    try {
      const loadedMirrors = await loadMirrors(bypassCache)
      if (shouldPlay) {
        await playBestMirror(loadedMirrors, mirrors.length > 0)
      } else {
        showServers()
      }
    } catch (error) {
      console.error("Failed to resolve playable links", error)
      reportLinkFailure(target, {
        message: error instanceof Error ? error.message : LOAD_FAILED_MESSAGE,
      })
    } finally {
      localResolveInFlight.current = false
      setIsResolving(false)
    }
  }

  const openLink = () => {
    const servers = getServers(mirrors)
    const knownServer = getRememberedServer(servers)
    if (knownServer) {
      onPlay(knownServer)
      return
    }
    if (mirrors.length > 0 && isExpanded) {
      setIsExpanded(false)
      return
    }
    if (
      mirrors.length > 0 &&
      (servers.length === 0 || isTooSoonToRetry(failure))
    ) {
      setIsExpanded(true)
      return
    }
    void resolveLink({ shouldPlay: true })
  }

  const refreshLink = () => {
    forgetServers(getServers(mirrors))
    void resolveLink({ bypassCache: true })
  }

  return {
    mirrors,
    isExpanded,
    failure,
    isResolving,
    displaySize: link.size,
    resolutionState: getResolvableContainerState(
      failure !== undefined,
      mirrors.length > 0,
      isExpanded
    ),
    openLink,
    refreshLink,
  }
}
