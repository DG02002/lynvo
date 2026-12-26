import { useLayoutEffect, useRef, useState } from "react"

import type { LinkItemActions } from "~/features/links/link-item-actions"
import { getLinkViewItemMetadata } from "~/features/links/link-metadata-accessors"
import { isPlayableLinkFresh } from "~/features/links/link-playback-metadata"
import {
  getMediaNodeInteractionState,
  getMediaNodeTarget,
} from "~/features/links/media-node-interaction"
import type {
  ExtractedLink,
  LinkMetadata,
  LinkViewItem,
} from "~/features/links/types"

interface UseResolvableContainerStateOptions {
  item: LinkViewItem
  link: ExtractedLink
  actions: LinkItemActions
  isResolving: boolean
  onSingleMirror: (mirror: ExtractedLink) => void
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
): ExtractedLink | undefined =>
  mirrors.length === 1 && isPlayableHttpLink(mirrors[0])
    ? mirrors[0]
    : undefined

const EMPTY_MIRRORS: Array<ExtractedLink> = []

const useLatestRef = <Value>(value: Value) => {
  const ref = useRef(value)
  useLayoutEffect(() => {
    ref.current = value
  }, [value])
  return ref
}

export const useResolvableContainerState = ({
  item,
  link,
  actions,
  isResolving: isExternallyResolving,
  onSingleMirror,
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
      : savedMirrors.filter(isMirrorAvailable)
  const [isExpanded, setIsExpanded] = useState(false)
  const [resolutionFailureMetadata, setResolutionFailureMetadata] =
    useState<LinkMetadata | null>(null)
  const [isResolving, setIsResolving] = useState(false)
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

  const applyMirrors = (
    availableMirrors: Array<ExtractedLink>,
    shouldPlay: boolean
  ) => {
    if (currentMetadata.current !== metadata) {
      return
    }
    setMirrorOverride({
      savedMirrorsAtCapture: savedMirrors,
      mirrors: availableMirrors,
    })
    if (!availableMirrors.length) {
      markResolutionFailed()
    }
    const singleMirror = getSinglePlayableMirror(availableMirrors)
    if (singleMirror && shouldPlay) {
      onSingleMirror(singleMirror)
    }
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
    setIsExpanded(true)
    setIsResolving(true)
    try {
      const resolvedLinks = await actions.expandMirror(
        item.url,
        getMediaNodeTarget(link),
        {
          bypassCache,
        }
      )
      const availableMirrors = resolvedLinks?.filter(isMirrorAvailable) ?? []
      applyMirrors(availableMirrors, shouldPlay)
    } catch (error) {
      console.error("Failed to resolve playable links", error)
      markResolutionFailed()
    } finally {
      localResolveInFlight.current = false
      setIsResolving(false)
    }
  }

  const openLink = () => {
    const singleMirror = getSinglePlayableMirror(mirrors)
    if (singleMirror) {
      setIsExpanded(true)
      onSingleMirror(singleMirror)
      return
    }
    if (mirrors.length) {
      setIsExpanded((currentValue) => !currentValue)
      return
    }
    void resolveLink({ shouldPlay: true })
  }

  const refreshLink = () => {
    if (!isResolveInFlight()) {
      setMirrorOverride({ savedMirrorsAtCapture: savedMirrors, mirrors: [] })
      void resolveLink({ bypassCache: true })
    }
  }

  return {
    mirrors,
    isExpanded,
    didResolutionFail,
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
