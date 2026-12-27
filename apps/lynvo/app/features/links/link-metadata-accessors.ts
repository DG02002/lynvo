import { text } from "@dg02002/lynvo-plugin-server-protocol/decoder"

import { DIRECT_MEDIA_PLUGIN_ID } from "~/lib/constants"

import { toFlatMeta } from "./link-metadata-normalization"
import { getMetadataPluginServerId } from "./link-source-fields"
import type { LinkMetadata, MetaData, LinkViewItem } from "./types"

export const getLinkViewItemPluginServerId = (item: LinkViewItem | undefined) =>
  item ? getMetadataPluginServerId(getLinkViewItemMetadata(item)) : undefined

export const getLinkViewItemSourceId = (item: LinkViewItem | undefined) => {
  if (!item) {
    return undefined
  }
  const pluginId = text.decode(getLinkViewItemMetadata(item).source.pluginId)
  return pluginId.ok ? pluginId.success : undefined
}

export const isDirectMediaItem = (item: LinkViewItem | undefined): boolean =>
  getLinkViewItemSourceId(item) === DIRECT_MEDIA_PLUGIN_ID

export const getLinkViewItemMetadata = (item: LinkViewItem): LinkMetadata =>
  item.metadata

export const getLinkViewItemFlatMeta = (item: LinkViewItem): MetaData =>
  toFlatMeta(getLinkViewItemMetadata(item))

export const getLinkViewItemExtractedLinks = (item: LinkViewItem) =>
  getLinkViewItemMetadata(item).extraction.extractedLinks

export const isLinkIncomplete = (item: LinkViewItem): boolean =>
  getLinkViewItemMetadata(item).extraction.isIncomplete === true

export const getLinkFileCount = (item: LinkViewItem): number =>
  item.isMissingFiles
    ? (item.card?.fileCount ?? 0)
    : getLinkViewItemExtractedLinks(item).length
