import { useEffect, useRef, useState } from "react"

import { rememberLinkClick } from "~/features/links/clicked-links"
import { isHostPage } from "~/features/links/copyable-links"
import {
  clearLinkFailure,
  reportLinkFailure,
  useLinkFailure,
} from "~/features/links/link-failures"
import type { ServerFailure } from "~/features/links/link-failures"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { getLinkViewItemMetadata } from "~/features/links/link-metadata-accessors"
import {
  isPlayableLinkFresh,
  keepFreshMirrors,
} from "~/features/links/link-playback-metadata"
import {
  getMediaNodeInteractionState,
  getMediaNodeTarget,
  isMirrorResolvableMediaNode,
} from "~/features/links/media-node-interaction"
import {
  describeServerFailures,
  forgetServers,
  getRememberedServer,
  getServerName,
  getServersToTry,
  pickServer,
  toServerFailure,
} from "~/features/links/server-pick"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"
import type { PlayerDefinition } from "~/lib/player-utils"

interface UseResolvableContainerStateOptions {
  item: LinkViewItem
  link: ExtractedLink
  actions: LinkItemActions
  isResolving: boolean
  onPlay: (server: ExtractedLink, player?: PlayerDefinition) => void
}

type Resolution =
  | { readonly kind: "found"; readonly server: ExtractedLink }
  | {
      readonly kind: "failed"
      readonly message: string
      readonly failures: ReadonlyArray<ServerFailure>
    }

const NO_LINKS_MESSAGE = "This file has no links that can be played."
const LOAD_FAILED_MESSAGE = "Playable links couldn’t be loaded. Try again."
const EMPTY_SERVERS: Array<ExtractedLink> = []

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : LOAD_FAILED_MESSAGE

const describeUnplayable = (links: ReadonlyArray<ExtractedLink>): string => {
  const pages = links.flatMap((link) =>
    link.copyOnly && !isHostPage(link) ? [getServerName(link)] : []
  )
  return pages.length > 0
    ? `This file is only on web pages that Lynvo can’t play: ${pages.join(", ")}.`
    : NO_LINKS_MESSAGE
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

const useServers = (item: LinkViewItem, target: string) => {
  const savedServers =
    getLinkViewItemMetadata(item).playback.resolvedMirrors?.[target] ??
    EMPTY_SERVERS
  const [override, setOverride] = useState<{
    savedServersAtCapture: Array<ExtractedLink>
    servers: Array<ExtractedLink>
  } | null>(null)
  return {
    servers:
      override?.savedServersAtCapture === savedServers
        ? override.servers
        : keepFreshMirrors(savedServers),
    setServers: (servers: Array<ExtractedLink>) =>
      setOverride({ savedServersAtCapture: savedServers, servers }),
  }
}

export const useResolvableContainerState = ({
  item,
  link,
  actions,
  isResolving: isExternallyResolving,
  onPlay,
}: UseResolvableContainerStateOptions) => {
  const target = getMediaNodeTarget(link)
  const { servers, setServers } = useServers(item, target)
  const failure = useLinkFailure(target)
  const [isResolving, setIsResolving] = useState(false)
  const isMountedRef = useIsMountedRef()
  const localResolveInFlight = useRef(false)

  const loadServers = async (
    bypassCache: boolean
  ): Promise<Array<ExtractedLink>> => {
    const links = await actions.expandMirror(item.url, target, { bypassCache })
    if (!links) {
      throw new Error(LOAD_FAILED_MESSAGE)
    }
    const freshLinks = links.filter((server) => isPlayableLinkFresh(server))
    if (freshLinks.length === 0) {
      throw new Error(NO_LINKS_MESSAGE)
    }
    setServers(freshLinks)
    return freshLinks
  }

  const resolveNestedServer = async (
    [nested, ...others]: ReadonlyArray<ExtractedLink>,
    failures: ReadonlyArray<ServerFailure>
  ): Promise<Resolution | undefined> => {
    if (!nested) {
      return undefined
    }
    const tryOthers = async (reason: string) => {
      const failed = [...failures, toServerFailure(nested, reason)]
      return (
        (await resolveNestedServer(others, failed)) ?? {
          kind: "failed" as const,
          message: describeServerFailures(failed),
          failures: failed,
        }
      )
    }
    try {
      const links = await actions.expandMirror(
        item.url,
        getMediaNodeTarget(nested)
      )
      const pick = await pickServer(getServersToTry(links ?? []))
      switch (pick.kind) {
        case "picked":
          return { kind: "found", server: pick.server }
        case "unchecked":
          return { kind: "failed", message: pick.message, failures }
        default:
          return await tryOthers(
            [...new Set(pick.failures.map(({ reason }) => reason))].join(
              " It "
            ) || "has no playable links."
          )
      }
    } catch (error) {
      return await tryOthers(`couldn’t be opened. ${getErrorMessage(error)}`)
    }
  }

  const findServer = async (
    links: ReadonlyArray<ExtractedLink>
  ): Promise<Resolution> => {
    const pick = await pickServer(getServersToTry(links))
    if (pick.kind === "picked") {
      return { kind: "found", server: pick.server }
    }
    if (pick.kind === "unchecked") {
      return { kind: "failed", message: pick.message, failures: [] }
    }
    const nested = await resolveNestedServer(
      links.filter(isMirrorResolvableMediaNode),
      pick.failures
    )
    if (nested) {
      return nested
    }
    const uncheckable = links.find(
      (server) =>
        getMediaNodeInteractionState(server).kind === "playable" &&
        !pick.failures.some(
          ({ target: failed }) => failed === getMediaNodeTarget(server)
        )
    )
    if (uncheckable && pick.failures.length === 0) {
      return { kind: "found", server: uncheckable }
    }
    return {
      kind: "failed",
      message:
        describeServerFailures(pick.failures) || describeUnplayable(links),
      failures: pick.failures,
    }
  }

  const findServerAgain = async (first: Resolution): Promise<Resolution> => {
    if (first.kind === "found" || first.failures.length === 0) {
      return first
    }
    try {
      return await findServer(await loadServers(true))
    } catch (error) {
      return {
        ...first,
        message: `${first.message}\nNew links: ${getErrorMessage(error)}`,
      }
    }
  }

  const run = async (
    resolve: () => Promise<Resolution>,
    onFound: (server: ExtractedLink) => void = () => undefined
  ): Promise<void> => {
    if (isExternallyResolving || localResolveInFlight.current) {
      return
    }
    localResolveInFlight.current = true
    setIsResolving(true)
    try {
      const resolution = await resolve()
      if (resolution.kind === "failed") {
        reportLinkFailure(target, {
          message: resolution.message,
          servers: resolution.failures,
        })
        return
      }
      clearLinkFailure(target)
      if (isMountedRef.current) {
        onFound(resolution.server)
      }
    } catch (error) {
      console.error("Failed to resolve playable links", error)
      reportLinkFailure(target, { message: getErrorMessage(error) })
    } finally {
      localResolveInFlight.current = false
      setIsResolving(false)
    }
  }

  const openLink = (player?: PlayerDefinition) => {
    rememberLinkClick(target)
    const knownServer = getRememberedServer(getServersToTry(servers))
    if (knownServer && !isExternallyResolving) {
      onPlay(knownServer, player)
      return
    }
    void run(
      async () => {
        const wasLoaded = servers.length > 0
        const first = await findServer(await loadServers(false))
        return wasLoaded ? await findServerAgain(first) : first
      },
      (server) => onPlay(server, player)
    )
  }

  const openServer = (server: ExtractedLink) => {
    rememberLinkClick(target)
    void run(
      () => findServer([server]),
      (working) => onPlay(working)
    )
  }

  const refreshLink = () => {
    forgetServers(getServersToTry(servers))
    void run(async () => await findServer(await loadServers(true)))
  }

  return {
    servers,
    failure,
    isResolving,
    openLink,
    openServer,
    refreshLink,
  }
}
