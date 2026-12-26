import { mergeUnique } from "./link-tree-metadata"
import { getMediaNodeTargetOrUndefined } from "./media-node-interaction"
import type { ExtractedLink, LinkMetadata } from "./types"

export const applyOpenedState = (
  links: Array<ExtractedLink>,
  openedUrls: Set<string>
): Array<ExtractedLink> =>
  links.map((link) => {
    const target = getMediaNodeTargetOrUndefined(link)
    const updated = {
      ...link,
      opened: target !== undefined && openedUrls.has(target),
    }
    if (!link.children) {
      return updated
    }
    return {
      ...updated,
      children: applyOpenedState(link.children, openedUrls),
    }
  })

export const withOpenedUrl = (
  metadata: LinkMetadata,
  linkUrl: string
): LinkMetadata => {
  return {
    ...metadata,
    playback: {
      ...metadata.playback,
      openedUrls: mergeUnique(metadata.playback.openedUrls, [linkUrl]),
    },
  }
}

export const withResolvedMirrors = (
  metadata: LinkMetadata,
  lazyItemUrl: string,
  mirrors: Array<ExtractedLink>
): LinkMetadata => {
  return {
    ...metadata,
    playback: {
      ...metadata.playback,
      resolvedMirrors: {
        ...metadata.playback.resolvedMirrors,
        [lazyItemUrl]: mirrors,
      },
    },
  }
}

export const isPlayableLinkFresh = (
  link: ExtractedLink,
  currentTimeMs: number = Date.now()
): boolean => link.expiry === undefined || link.expiry > currentTimeMs
