import {
  decodeHtmlEntities,
  getLynvoManifestExtension,
  getMatchedPlugin,
} from "@dg02002/lynvo-plugin-server-protocol"
import type {
  ExtractPending,
  ExtractSuccessResponse,
  ExtractUsageDelta,
  MediaNode,
  PluginMetadata,
  PluginServerManifest,
} from "@dg02002/lynvo-plugin-server-protocol"
import { literal, struct } from "@dg02002/lynvo-plugin-server-protocol/decoder"

import type { ExtractedLink, MetaData } from "~/features/links/types"
import { mapNodesToExtractedLinks } from "~/lib/plugin-server-utils"

export interface ExtractionResult {
  readonly links: Array<ExtractedLink>
  readonly meta: MetaData
  readonly isIncomplete?: true
  readonly pending?: ExtractPending
  readonly usageDelta?: ReadonlyArray<ExtractUsageDelta>
}

const incompleteExtension = struct({
  lynvo: struct({ isIncomplete: literal(true) }),
})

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

interface GetPluginServerMetadataInput {
  manifest: PluginServerManifest
  pluginServerId: string
  targetUrl?: string
  pluginId?: string
}

export interface PluginServerMetadata {
  filename: string
  pluginName: string
  pluginServerId: string
  pluginId?: string
  sourceName?: string
  sourceIconUrl?: string
  sourceStatus?: "active" | "maintenance" | "degraded" | "down"
  sourceVersion?: string
  sourceCredentialKind?: "domain-password" | "http-basic"
  routeSourceName?: string
  routeSourceIconUrl?: string
}

const addPluginSourceIdentity = (
  metadata: PluginServerMetadata,
  source: PluginMetadata | undefined
): void => {
  if (source?.id) {
    metadata.pluginId = source.id
  }
  if (source?.displayName) {
    metadata.sourceName = decodeHtmlEntities(source.displayName)
  }
  if (source?.iconUrl) {
    metadata.sourceIconUrl = source.iconUrl
  }
}

const addPluginSourceStatus = (
  metadata: PluginServerMetadata,
  source: PluginMetadata | undefined
): void => {
  if (source?.status) {
    metadata.sourceStatus = source.status
  }
  if (source?.version) {
    metadata.sourceVersion = source.version
  }
  if (source?.credential) {
    metadata.sourceCredentialKind = source.credential.kind
  }
}

const addRouteSourceMetadata = (
  metadata: PluginServerMetadata,
  routeSource: PluginMetadata | undefined
): void => {
  if (routeSource?.displayName) {
    metadata.routeSourceName = decodeHtmlEntities(routeSource.displayName)
  }
  if (routeSource?.iconUrl) {
    metadata.routeSourceIconUrl = routeSource.iconUrl
  }
}

const createPluginServerMetadata = (
  manifest: PluginServerManifest,
  pluginServerId: string
): PluginServerMetadata => ({
  filename: "",
  pluginName: decodeHtmlEntities(manifest.displayName),
  pluginServerId,
})

const getRouteSource = (
  manifest: PluginServerManifest,
  source: PluginMetadata | undefined
): PluginMetadata | undefined => {
  const routeSourceId = source?.routesToPluginId
  if (!routeSourceId) {
    return undefined
  }
  return getLynvoManifestExtension(manifest).plugins?.find(
    (candidate) => candidate.id === routeSourceId
  )
}

const addExtractionPluginMetadata = (
  metadata: MetaData,
  plugin: ExtractSuccessResponse["plugin"],
  source: PluginMetadata | undefined
): void => {
  const sourceId = plugin.pluginId || source?.id
  if (sourceId) {
    metadata.pluginId = sourceId
  }
  const sourceName = plugin.pluginName || source?.displayName
  if (sourceName) {
    metadata.sourceName = decodeHtmlEntities(sourceName)
  }
  const sourceIconUrl = plugin.pluginIconUrl || source?.iconUrl
  if (sourceIconUrl) {
    metadata.sourceIconUrl = sourceIconUrl
  }
}

const addExtractionSourceDetails = (
  metadata: MetaData,
  plugin: ExtractSuccessResponse["plugin"],
  source: PluginMetadata | undefined
): void => {
  if (source?.status) {
    metadata.sourceStatus = source.status
  }
  if (source?.version) {
    metadata.sourceVersion = source.version
  }
  if (source?.credential) {
    metadata.sourceCredentialKind = source.credential.kind
  }
  if (plugin.pageTitle) {
    metadata.pageTitle = cleanName(plugin.pageTitle)
  }
  if (plugin.audio) {
    metadata.audio = decodeHtmlEntities(plugin.audio)
  }
}

const getPluginMetadataSource = (
  manifest: PluginServerManifest,
  targetUrl: string | undefined,
  pluginId: string | undefined
): PluginMetadata | undefined => {
  if (pluginId) {
    return getLynvoManifestExtension(manifest).plugins?.find(
      (candidate) => candidate.id === pluginId
    )
  }

  if (targetUrl) {
    return getMatchedPlugin(manifest, targetUrl)
  }

  return undefined
}

export const getPluginServerMetadata = ({
  manifest,
  pluginServerId,
  targetUrl,
  pluginId,
}: GetPluginServerMetadataInput): PluginServerMetadata => {
  const source = getPluginMetadataSource(manifest, targetUrl, pluginId)
  const routeSource = getRouteSource(manifest, source)
  const metadata = createPluginServerMetadata(manifest, pluginServerId)
  addPluginSourceIdentity(metadata, source)
  addPluginSourceStatus(metadata, source)
  addRouteSourceMetadata(metadata, routeSource)
  return metadata
}

export const mapFirstPages = (
  nodes: ReadonlyArray<MediaNode>
): Array<ExtractedLink> => mapNodesToExtractedLinks(nodes.map(normalizeNode))

export const mapExtractionResult = (
  result: ExtractSuccessResponse,
  pluginServerId: string,
  source?: PluginMetadata
): ExtractionResult => {
  const metadata: MetaData = {
    pluginName: decodeHtmlEntities(
      result.plugin.displayName || result.plugin.pluginServerId
    ),
    pluginServerId,
  }
  addExtractionPluginMetadata(metadata, result.plugin, source)
  addExtractionSourceDetails(metadata, result.plugin, source)
  return {
    links: mapFirstPages(result.nodes),
    meta: metadata,
    ...(incompleteExtension.decode(result.extensions).ok && {
      isIncomplete: true,
    }),
    pending: result.pending,
    usageDelta: result.usageDelta,
  }
}
