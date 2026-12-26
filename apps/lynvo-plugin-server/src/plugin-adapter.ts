import type {
  MediaNode,
  PluginServerMatcher,
  PluginCredential,
  ExtractSuccessResponse,
  ExtractRequest,
} from "@dg02002/lynvo-plugin-server-protocol"

import { PLUGIN_SERVER_ID, PLUGIN_SERVER_NAME } from "./constants"

export interface PluginRetryPolicy {
  readonly maxRetries: number
  readonly delayMs: number
}

export interface SourceRequestContext {
  readonly retry?: PluginRetryPolicy | undefined
  readonly signal?: AbortSignal
  readonly startedAtMs: number
  readonly onFirstPages?: (nodes: ReadonlyArray<MediaNode>) => void
}

export interface PluginAdapterOptions {
  request: ExtractRequest
  targetUrl: string
  plugin: LynvoPluginDefinition
  publicAssetOrigin?: string
  sourceRequestContext?: SourceRequestContext | undefined
}

export interface LynvoPluginDefinition {
  id: string
  displayName: string
  description: string
  homepage: string
  iconPath?: string
  status: "active" | "maintenance" | "degraded" | "down"
  version: string
  matchStrategy?: "static" | "probe"
  matchers?: Array<PluginServerMatcher>
  credential?: PluginCredential
  discovery?: { confidence: "pattern" | "verified" }
  retry?: PluginRetryPolicy | undefined
  extract: (options: PluginAdapterOptions) => Promise<ExtractSuccessResponse>
}

export const getSourceRequestContext = (
  plugin: LynvoPluginDefinition,
  sourceRequestContext?: SourceRequestContext
): SourceRequestContext =>
  sourceRequestContext ?? {
    retry: plugin.retry,
    startedAtMs: Date.now(),
  }

export const createPluginResponseMetadata = (
  plugin: LynvoPluginDefinition,
  publicAssetOrigin?: string,
  pageTitle?: string
): ExtractSuccessResponse["plugin"] => {
  const base = {
    pluginServerId: PLUGIN_SERVER_ID,
    displayName: PLUGIN_SERVER_NAME,
    pluginId: plugin.id,
    pluginName: plugin.displayName,
  }
  const withIcon =
    publicAssetOrigin && plugin.iconPath
      ? { ...base, pluginIconUrl: `${publicAssetOrigin}${plugin.iconPath}` }
      : base
  const withTitle = pageTitle ? { ...withIcon, pageTitle } : withIcon
  return withTitle
}
