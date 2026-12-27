import { numeric, text } from "@dg02002/lynvo-plugin-server-protocol/decoder"

import type { LinkMetadata, MetaData } from "./types"

export const getMetadataPluginServerId = (
  metadata: LinkMetadata | MetaData | undefined
) => {
  if (!metadata) {
    return undefined
  }

  if ("source" in metadata) {
    const pluginServerId = text.decode(metadata.source.pluginServerId)
    return pluginServerId.ok ? pluginServerId.success : undefined
  }

  return metadata.pluginServerId
}

export type LinkSourceFields = Omit<
  MetaData,
  "routeSourceName" | "routeSourceIconUrl"
>

const getSourceString = (
  source: LinkMetadata["source"] | undefined,
  key: string
) => {
  const result = text.decode(source?.[key])
  return result.ok ? result.success : undefined
}

const getSourceNumber = (
  source: LinkMetadata["source"] | undefined,
  key: string
) => {
  const result = numeric.decode(source?.[key])
  return result.ok ? result.success : undefined
}

const getRangeRequest = (source: LinkMetadata["source"] | undefined) => {
  const value = source?.rangeRequest
  return value === "supported" || value === "unsupported" || value === "unknown"
    ? value
    : undefined
}

const getSourceStatus = (source: LinkMetadata["source"] | undefined) => {
  const value = source?.sourceStatus
  return value === "active" ||
    value === "maintenance" ||
    value === "degraded" ||
    value === "down"
    ? value
    : undefined
}

const getSourceCredentialKind = (
  source: LinkMetadata["source"] | undefined
) => {
  const value = source?.sourceCredentialKind
  return value === "domain-password" || value === "http-basic"
    ? value
    : undefined
}

export const getLinkSourceFields = (
  metadata: LinkMetadata
): LinkSourceFields => ({
  filename: getSourceString(metadata.source, "filename"),
  contentType: getSourceString(metadata.source, "contentType"),
  contentLength: getSourceNumber(metadata.source, "contentLength"),
  lastModified: getSourceString(metadata.source, "lastModified"),
  rangeRequest: getRangeRequest(metadata.source),
  pluginName: getSourceString(metadata.source, "pluginName"),
  pluginIcon: getSourceString(metadata.source, "pluginIcon"),
  pluginId: getSourceString(metadata.source, "pluginId"),
  sourceName: getSourceString(metadata.source, "sourceName"),
  sourceIconUrl: getSourceString(metadata.source, "sourceIconUrl"),
  sourceStatus: getSourceStatus(metadata.source),
  sourceVersion: getSourceString(metadata.source, "sourceVersion"),
  sourceCredentialKind: getSourceCredentialKind(metadata.source),
  audio: getSourceString(metadata.source, "audio"),
  pageTitle: getSourceString(metadata.source, "pageTitle"),
  title: getSourceString(metadata.source, "title"),
  badge: getSourceString(metadata.source, "badge"),
  pluginServerId: getMetadataPluginServerId(metadata),
})
