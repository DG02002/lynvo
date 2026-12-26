import {
  getLinkViewItemSourceId,
  getLinkViewItemPluginServerId,
} from "~/features/links/link-metadata-accessors"
import { mergeDefinedMeta } from "~/features/links/link-metadata-normalization"
import { attachResolvedChildren } from "~/features/links/link-tree-metadata"
import type {
  ExtractedLink,
  MetaData,
  LinkViewItem,
} from "~/features/links/types"

import { defaultExtractionClient } from "./client"
import { decideSavePresentation } from "./presentation"

declare global {
  interface ExtractionTransport {
    extract: (request: {
      url: string
      pluginServerId?: string
      pluginId?: string
      kind?: "source" | "node"
    }) => Promise<{ links: Array<ExtractedLink>; meta?: MetaData }>
  }

  interface PrepareExtractionOptions {
    targetUrl: string
    links: ReadonlyArray<LinkViewItem>
    existingMeta?: MetaData
  }

  interface ExtractionOrchestration {
    prepareSource: (options: PrepareExtractionOptions) => Promise<{
      mergedMeta: MetaData
      presentation: ReturnType<typeof decideSavePresentation>
    }>
    refreshSource: (item: LinkViewItem) => Promise<Array<ExtractedLink>>
    resolveMirror: (
      item: LinkViewItem | undefined,
      lazyItemUrl: string
    ) => Promise<Array<ExtractedLink>>
    resolveFolder: (options: {
      folderUrl: string
      pluginServerId?: string
      pluginId?: string
    }) => Promise<Array<ExtractedLink>>
    expandFolder: (options: {
      item: LinkViewItem
      linkId: string
      linkUrl: string
    }) => Promise<Array<ExtractedLink>>
  }
}

const getSavedPluginServerId = (item: LinkViewItem | undefined) =>
  getLinkViewItemPluginServerId(item) || undefined

const getSavedSourceId = (item: LinkViewItem | undefined) =>
  getLinkViewItemSourceId(item) || undefined

export const createExtractionOrchestration = (
  transport: ExtractionTransport
): ExtractionOrchestration => {
  const extractSavedItemNode = async (
    item: LinkViewItem | undefined,
    url: string
  ) => {
    const pluginServerId = getSavedPluginServerId(item)
    return await transport.extract({
      url,
      pluginServerId,
      pluginId: getSavedSourceId(item),
      kind: pluginServerId ? "node" : undefined,
    })
  }
  const extractFolder = async (
    folderUrl: string,
    pluginServerId?: string,
    pluginId?: string
  ) =>
    (
      await transport.extract({
        url: folderUrl,
        pluginServerId,
        pluginId,
        kind: pluginServerId ? "node" : undefined,
      })
    ).links

  return {
    prepareSource: async ({ targetUrl, links, existingMeta }) => {
      const existingItem = links.find((item) => item.url === targetUrl)
      const pluginServerId = getSavedPluginServerId(existingItem)
      const pluginId = getSavedSourceId(existingItem)
      const extraction = await transport.extract({
        url: targetUrl,
        pluginServerId,
        pluginId,
      })
      return {
        mergedMeta: mergeDefinedMeta(
          mergeDefinedMeta({ pluginServerId, pluginId }, existingMeta),
          extraction.meta
        ),
        presentation: decideSavePresentation(extraction.links),
      }
    },
    refreshSource: async (item) => {
      const result = await transport.extract({
        url: item.url,
        pluginServerId: getSavedPluginServerId(item),
        pluginId: getSavedSourceId(item),
      })
      return result.links
    },
    resolveMirror: async (item, lazyItemUrl) =>
      (await extractSavedItemNode(item, lazyItemUrl)).links,
    resolveFolder: async ({ folderUrl, pluginServerId, pluginId }) =>
      await extractFolder(folderUrl, pluginServerId, pluginId),
    expandFolder: async ({ item, linkId, linkUrl }) => {
      const resolvedChildren = await extractFolder(
        linkUrl,
        getSavedPluginServerId(item),
        getSavedSourceId(item)
      )
      return attachResolvedChildren({
        links: item.metadata.extraction.extractedLinks,
        linkId,
        linkUrl,
        resolvedChildren,
      })
    },
  }
}

export const extractionOrchestration = createExtractionOrchestration(
  defaultExtractionClient
)
