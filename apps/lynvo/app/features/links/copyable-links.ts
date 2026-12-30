import {
  getMediaNodeInteractionState,
  getMediaNodeTargetOrUndefined,
} from "./media-node-interaction"
import { getServerName } from "./server-pick"
import type { ExtractedLink } from "./types"

interface CopyableLink {
  readonly label: string
  readonly url: string
}

export interface CopyableLinks {
  readonly pageLinks: ReadonlyArray<CopyableLink>
  readonly serverLinks: ReadonlyArray<CopyableLink>
}

interface CopyableLinksOptions {
  readonly sourceUrl: string
  readonly isSavedLink?: boolean
  readonly link?: ExtractedLink
  readonly servers?: ReadonlyArray<ExtractedLink>
}

export const isHostPage = (server: ExtractedLink): boolean =>
  server.copyOnly === true && server.sourceName === server.label

export const getCopyableLinks = ({
  sourceUrl,
  isSavedLink = false,
  link,
  servers = [],
}: CopyableLinksOptions): CopyableLinks => {
  const linkUrl = link && getMediaNodeTargetOrUndefined(link)
  const isPlayable =
    link !== undefined && getMediaNodeInteractionState(link).kind === "playable"
  const seenUrls = new Set<string>()
  const toLinks = (
    entries: ReadonlyArray<{ label: string; url: string | undefined }>
  ): Array<CopyableLink> =>
    entries.flatMap(({ label, url }) => {
      if (!url || seenUrls.has(url)) {
        return []
      }
      seenUrls.add(url)
      return [{ label, url }]
    })
  const hostPages = servers.filter(isHostPage).map((page) => ({
    label: `Copy ${page.label} link`,
    url: getMediaNodeTargetOrUndefined(page),
  }))
  const isItemHostPage = hostPages.some(({ url }) => url === linkUrl)
  return {
    pageLinks: toLinks([
      {
        label: "Copy item link",
        url: isPlayable || isItemHostPage ? undefined : linkUrl,
      },
      ...hostPages,
      {
        label: "Copy saved link",
        url: isSavedLink || linkUrl === undefined ? sourceUrl : undefined,
      },
    ]),
    serverLinks: toLinks([
      { label: "Playable link", url: isPlayable ? linkUrl : undefined },
      ...servers.map((server) => ({
        label: getServerName(server),
        url: getMediaNodeTargetOrUndefined(server),
      })),
    ]),
  }
}
