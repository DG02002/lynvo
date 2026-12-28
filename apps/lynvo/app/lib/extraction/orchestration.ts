import {
  getLinkViewItemSourceId,
  getLinkViewItemPluginServerId,
} from "~/features/links/link-metadata-accessors"
import { mergeDefinedMeta } from "~/features/links/link-metadata-normalization"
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
      linkId?: string
      pluginServerId?: string
      pluginId?: string
      kind?: "source" | "node"
      isFolder?: boolean
    }) => Promise<ExtractedSource>
  }

  interface ExtractedSource {
    links: Array<ExtractedLink>
    meta?: MetaData
    isIncomplete?: boolean
  }

  interface PrepareExtractionOptions {
    targetUrl: string
    links: ReadonlyArray<LinkViewItem>
    existingMeta?: MetaData
  }

  interface ExtractionOrchestration {
    prepareSource: (options: PrepareExtractionOptions) => Promise<{
      mergedMeta: MetaData
      isIncomplete?: boolean
      presentation: ReturnType<typeof decideSavePresentation>
    }>
    refreshSource: (item: LinkViewItem) => Promise<ExtractedSource>
    resolveMirror: (
      item: LinkViewItem | undefined,
      lazyItemUrl: string
    ) => Promise<Array<ExtractedLink>>
    resolveFolder: (options: {
      folderUrl: string
      linkId?: string
      pluginServerId?: string
      pluginId?: string
    }) => Promise<Array<ExtractedLink>>
  }
}

const getSavedPluginServerId = (item: LinkViewItem | undefined) =>
  getLinkViewItemPluginServerId(item) || undefined

const getSavedSourceId = (item: LinkViewItem | undefined) =>
  getLinkViewItemSourceId(item) || undefined

const createExtractionOrchestration = (
  transport: ExtractionTransport
): ExtractionOrchestration => {
  const extractSavedItemNode = async (
    item: LinkViewItem | undefined,
    url: string
  ) => {
    const pluginServerId = getSavedPluginServerId(item)
    return await transport.extract({
      url,
      linkId: item?.id,
      pluginServerId,
      pluginId: getSavedSourceId(item),
      kind: pluginServerId ? "node" : undefined,
    })
  }
  return {
    prepareSource: async ({ targetUrl, links, existingMeta }) => {
      const existingItem = links.find((item) => item.url === targetUrl)
      const pluginServerId = getSavedPluginServerId(existingItem)
      const pluginId = getSavedSourceId(existingItem)
      const extraction = await transport.extract({
        url: targetUrl,
        linkId: existingItem?.id,
        pluginServerId,
        pluginId,
      })
      return {
        mergedMeta: mergeDefinedMeta(
          mergeDefinedMeta({ pluginServerId, pluginId }, existingMeta),
          extraction.meta
        ),
        isIncomplete: extraction.isIncomplete,
        presentation: decideSavePresentation(extraction.links),
      }
    },
    refreshSource: async (item) =>
      await transport.extract({
        url: item.url,
        linkId: item.id,
        pluginServerId: getSavedPluginServerId(item),
        pluginId: getSavedSourceId(item),
      }),
    resolveMirror: async (item, lazyItemUrl) =>
      (await extractSavedItemNode(item, lazyItemUrl)).links,
    resolveFolder: async ({ folderUrl, linkId, pluginServerId, pluginId }) =>
      (
        await transport.extract({
          url: folderUrl,
          linkId,
          pluginServerId,
          pluginId,
          kind: pluginServerId ? "node" : undefined,
          isFolder: true,
        })
      ).links,
  }
}

export const extractionOrchestration = createExtractionOrchestration(
  defaultExtractionClient
)
