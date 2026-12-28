import { decodeHtmlEntities } from "@dg02002/lynvo-plugin-server-protocol"
import type {
  ExtractPending,
  ExtractSuccessResponse,
  MediaNode,
  PluginMetadata,
  PluginServerManifest,
} from "@dg02002/lynvo-plugin-server-protocol"

import type { ExtractedLink, MetaData } from "~/features/links/types"
import { mapNodesToExtractedLinks } from "~/lib/plugin-server-utils"

export interface ExtractionResult {
  readonly links: Array<ExtractedLink>
  readonly meta: MetaData
  readonly isIncomplete?: boolean
  readonly pending?: ExtractPending
}

const EMOJI =
  /\s*(?:[\p{RGI_Emoji}[\p{Extended_Pictographic}--[©®™]]]\u{FE0F}?)+\s*/gv

const cleanName = (value: string): string => {
  const name = decodeHtmlEntities(value)
  const plainName = name
    .replaceAll(EMOJI, (match) => (/\s/.test(match) ? " " : ""))
    .trim()
  return plainName || name
}

const normalizeNode = (node: MediaNode): MediaNode => {
  const text = {
    label: cleanName(node.label),
    ...(node.badge && { badge: decodeHtmlEntities(node.badge) }),
    ...(node.size && { size: decodeHtmlEntities(node.size) }),
    ...(node.sourceName && { sourceName: decodeHtmlEntities(node.sourceName) }),
  }
  return node.kind === "group"
    ? { ...node, ...text, children: node.children.map(normalizeNode) }
    : { ...node, ...text }
}

export const mapFirstPages = (
  nodes: ReadonlyArray<MediaNode>
): Array<ExtractedLink> => mapNodesToExtractedLinks(nodes.map(normalizeNode))

export const describeSource = (
  route: { readonly serverId: string; readonly manifest: PluginServerManifest },
  plugin: PluginMetadata | undefined
): MetaData => ({
  pluginName: decodeHtmlEntities(route.manifest.displayName),
  pluginServerId: route.serverId,
  ...(plugin && {
    pluginId: plugin.id,
    sourceName: decodeHtmlEntities(plugin.displayName),
    sourceStatus: plugin.status,
    sourceVersion: plugin.version,
  }),
  ...(plugin?.iconUrl && { sourceIconUrl: plugin.iconUrl }),
  ...(plugin?.credential && { sourceCredentialKind: plugin.credential.kind }),
})

export const mapExtractionResult = (
  { nodes, pageTitle, audio, isIncomplete, pending }: ExtractSuccessResponse,
  source: MetaData
): ExtractionResult => ({
  links: mapFirstPages(nodes),
  meta: {
    ...source,
    ...(pageTitle && { pageTitle: cleanName(pageTitle) }),
    ...(audio && { audio: decodeHtmlEntities(audio) }),
  },
  isIncomplete,
  pending,
})
