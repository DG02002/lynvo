import type { LinkFiles } from "~shared/api-contracts"
import { appendLinkDebugLog } from "~shared/link-debug-log"
import type { LinkOperation } from "~shared/link-operations"

import {
  attachResolvedChildren,
  mergeUnique,
  removeLinkFromTree,
  stripOpenedFlags,
} from "./link-tree-metadata"
import type { ExtractedLink, LinkMetadata } from "./types"

export const pruneExpiredMirrors = (
  mirrors: Readonly<Record<string, ReadonlyArray<ExtractedLink>>>,
  now: number
): Record<string, Array<ExtractedLink>> => {
  const fresh: Record<string, Array<ExtractedLink>> = {}
  for (const [target, links] of Object.entries(mirrors)) {
    const playable = links.filter(
      (link) => link.expiry === undefined || link.expiry > now
    )
    if (playable.length > 0) {
      fresh[target] = playable
    }
  }
  return fresh
}

export const withLinkFiles = (
  metadata: LinkMetadata,
  files: Pick<LinkFiles, "extractedLinks" | "openedUrls" | "resolvedMirrors">
): LinkMetadata => ({
  ...metadata,
  extraction: { ...metadata.extraction, extractedLinks: files.extractedLinks },
  playback: {
    openedUrls: mergeUnique(metadata.playback.openedUrls, files.openedUrls),
    resolvedMirrors: files.resolvedMirrors,
  },
})

const withLinks = (
  metadata: LinkMetadata,
  extractedLinks: Array<ExtractedLink>
): LinkMetadata => ({
  ...metadata,
  extraction: { ...metadata.extraction, extractedLinks },
})

export const applyLinkOperation = (
  metadata: LinkMetadata,
  operation: LinkOperation,
  now: number
): LinkMetadata => {
  const { extraction, playback } = metadata
  switch (operation.kind) {
    case "markOpened":
      return {
        ...metadata,
        playback: {
          ...playback,
          openedUrls: mergeUnique(playback.openedUrls, [operation.linkUrl]),
        },
      }
    case "setArtwork": {
      const { kind: _kind, ...artwork } = operation
      return { ...metadata, artwork }
    }
    case "cacheMirrors":
      return {
        ...metadata,
        playback: {
          ...playback,
          resolvedMirrors: pruneExpiredMirrors(
            {
              ...playback.resolvedMirrors,
              [operation.lazyItemUrl]: operation.mirrors,
            },
            now
          ),
        },
      }
    case "attachFolder":
      return withLinks(
        metadata,
        attachResolvedChildren({
          links: extraction.extractedLinks,
          linkId: operation.linkKey,
          linkUrl: operation.linkUrl,
          resolvedChildren: stripOpenedFlags(operation.children),
        })
      )
    case "removeExtractedLink":
      return {
        ...withLinks(
          metadata,
          removeLinkFromTree(extraction.extractedLinks, operation.linkKey)
        ),
        playback: {
          ...playback,
          openedUrls: playback.openedUrls.filter(
            (url) => url !== operation.linkUrl
          ),
        },
      }
    case "replaceExtraction":
      return {
        ...metadata,
        extraction: {
          extractedLinks: stripOpenedFlags(operation.extractedLinks),
          extractedAt: now,
          selectionFinalized:
            operation.selectionFinalized ?? extraction.selectionFinalized,
          ...(operation.isIncomplete && { isIncomplete: true }),
        },
        playback: { ...playback, resolvedMirrors: {} },
        ...(operation.debugLogEntry && {
          debugLog: appendLinkDebugLog(
            metadata.debugLog,
            operation.debugLogEntry
          ),
        }),
      }
    default:
      return {
        ...metadata,
        debugLog: appendLinkDebugLog(
          metadata.debugLog,
          operation.debugLogEntry
        ),
      }
  }
}
