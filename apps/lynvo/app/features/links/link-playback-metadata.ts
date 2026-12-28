import { getMediaNodeTargetOrUndefined } from "./media-node-interaction"
import type { ExtractedLink } from "./types"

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

export const isPlayableLinkFresh = (
  link: ExtractedLink,
  currentTimeMs: number = Date.now()
): boolean => link.expiry === undefined || link.expiry > currentTimeMs

export const keepFreshMirrors = (
  mirrors: ReadonlyArray<ExtractedLink>,
  currentTimeMs?: number
): Array<ExtractedLink> =>
  mirrors.every((mirror) => isPlayableLinkFresh(mirror, currentTimeMs))
    ? [...mirrors]
    : []
