import type {
  MediaNode,
  ExtractSuccessResponse,
  ExtractRequest,
} from "@dg02002/lynvo-plugin-server-protocol"

import { PLUGIN_SERVER_ID, PLUGIN_SERVER_NAME } from "./constants"
import type { PluginDetails } from "./plugin-details"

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

export interface LynvoPluginDefinition extends PluginDetails {
  readonly retry?: PluginRetryPolicy | undefined
  readonly extract: (
    options: PluginAdapterOptions
  ) => Promise<ExtractSuccessResponse>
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
