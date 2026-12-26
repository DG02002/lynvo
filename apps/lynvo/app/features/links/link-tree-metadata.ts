import {
  getMediaNodeKey,
  getMediaNodeTargetOrUndefined,
} from "./media-node-interaction"
import type { ExtractedLink } from "./types"

export const stripOpenedFlags = (
  links: Array<ExtractedLink> = []
): Array<ExtractedLink> =>
  links.map(({ opened: _opened, children, ...link }) => {
    if (!children) {
      return link
    }
    return { ...link, children: stripOpenedFlags(children) }
  })

export const removeLinkFromTree = (
  links: Array<ExtractedLink>,
  linkKey: string
): Array<ExtractedLink> =>
  links.reduce<Array<ExtractedLink>>((remainingLinks, link) => {
    if (getMediaNodeKey(link) === linkKey) {
      return remainingLinks
    }

    remainingLinks.push(
      link.children
        ? { ...link, children: removeLinkFromTree(link.children, linkKey) }
        : link
    )
    return remainingLinks
  }, [])

export const attachResolvedChildren = ({
  links,
  linkId,
  linkUrl,
  resolvedChildren,
}: {
  links: Array<ExtractedLink>
  linkId: string
  linkUrl: string
  resolvedChildren: Array<ExtractedLink>
}): Array<ExtractedLink> =>
  links.map((link) => {
    if (
      getMediaNodeKey(link) === linkId &&
      getMediaNodeTargetOrUndefined(link) === linkUrl
    ) {
      return { ...link, children: resolvedChildren, childrenResolved: true }
    }
    return link.children
      ? {
          ...link,
          children: attachResolvedChildren({
            links: link.children,
            linkId,
            linkUrl,
            resolvedChildren,
          }),
        }
      : link
  })

export const mergeUnique = (
  ...lists: Array<Array<string | undefined> | undefined>
) => {
  const values = new Set<string>()
  for (const list of lists) {
    for (const value of list ?? []) {
      if (value) {
        values.add(value)
      }
    }
  }
  return [...values]
}
