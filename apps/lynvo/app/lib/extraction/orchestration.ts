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
    getMetadata: (request: {
      url: string
      pluginServerId?: string
      pluginId?: string
    }) => Promise<MetaData>
  }

  interface PrepareExtractionOptions {
    targetUrl: string
    links: Array<LinkViewItem>
    sourceMetadata?: MetaData
    existingMeta?: MetaData
  }

  interface ExtractionOrchestration {
    getSourceMetadata: (
      targetUrl: string,
      links: Array<LinkViewItem>
    ) => Promise<MetaData>
    prepareSource: (options: PrepareExtractionOptions) => Promise<{
      metadata: MetaData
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
  const getSourceMetadata = async (
    targetUrl: string,
    links: Array<LinkViewItem>
  ) => {
    const existingItem = links.find((item) => item.url === targetUrl)
    const pluginServerId = getSavedPluginServerId(existingItem)
    const pluginId = getSavedSourceId(existingItem)
    const metadata = await transport.getMetadata({
      url: targetUrl,
      pluginServerId,
      pluginId,
    })
    return mergeDefinedMeta(metadata, { pluginServerId, pluginId })
  }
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
    getSourceMetadata,
    prepareSource: async ({
      targetUrl,
      links,
      sourceMetadata,
      existingMeta,
    }) => {
      const existingItem = links.find((item) => item.url === targetUrl)
      const savedPluginServerId = getSavedPluginServerId(existingItem)
      const savedPluginId = getSavedSourceId(existingItem)
      const metadataPromise: Promise<MetaData> =
        sourceMetadata !== undefined
          ? Promise.resolve(sourceMetadata)
          : getSourceMetadata(targetUrl, links)
      // When the saved item already routes the extraction to its Plugin
      // Server, metadata is only merged afterwards, so both requests run in
      // parallel instead of waiting for metadata before extracting.
      const canRouteFromSavedItem =
        savedPluginServerId !== undefined && savedPluginId !== undefined
      const extractionPromise = canRouteFromSavedItem
        ? transport.extract({
            url: targetUrl,
            pluginServerId: savedPluginServerId,
            pluginId: savedPluginId,
          })
        : metadataPromise.then((metadata) =>
            transport.extract({
              url: targetUrl,
              pluginServerId: savedPluginServerId ?? metadata.pluginServerId,
              pluginId: savedPluginId ?? metadata.pluginId,
            })
          )
      const [metadata, extraction] = await Promise.all([
        metadataPromise,
        extractionPromise,
      ])
      const metadataWithRoute = mergeDefinedMeta(metadata, {
        pluginServerId: savedPluginServerId ?? metadata.pluginServerId,
        pluginId: savedPluginId ?? metadata.pluginId,
      })
      const mergedMeta = mergeDefinedMeta(
        mergeDefinedMeta(metadataWithRoute, existingMeta),
        extraction.meta
      )
      return {
        metadata: metadataWithRoute,
        mergedMeta,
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
