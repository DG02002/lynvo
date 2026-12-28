import {
  collectHtml,
  matchPluginServerUrl,
  PROTOCOL_VERSION,
  ProtocolError,
} from "@dg02002/lynvo-plugin-server-protocol"
import type {
  PluginMetadata,
  PluginServerManifest,
  ExtractSuccessResponse,
  ExtractRequest,
  ExtractTarget,
} from "@dg02002/lynvo-plugin-server-protocol"

import {
  BHADOO_SOURCE_ID,
  DIRECT_MEDIA_SOURCE_ID,
  PLUGIN_SERVER_ID,
  PLUGIN_SERVER_NAME,
  GOOGLE_DRIVE_PUBLIC_FILES_SOURCE_ID,
  ONEDRIVE_SOURCE_ID,
} from "./constants"
import type {
  LynvoPluginDefinition,
  SourceRequestContext,
} from "./plugin-adapter"
import { PLUGIN_DETAILS } from "./plugin-details"
import { extractBhadooGoogleDriveIndex } from "./sources/bhadoo-google-drive-index"
import { extractDirectMedia } from "./sources/direct-media"
import { DEFAULT_SOURCE_RETRY_POLICY } from "./sources/fetch-with-retries"
import { extractGoogleDrivePublicLink } from "./sources/google-drive-public-files"
import { extractOneDriveIndex } from "./sources/onedrive-index"
import {
  fetchValidatedUpstream,
  readBoundedUpstreamText,
} from "./upstream-response"

const ONEDRIVE_INDEX_REPOSITORY_URL =
  "https://github.com/spencerwooo/onedrive-vercel-index"

const isProbePlugin = (plugin: LynvoPluginDefinition): boolean =>
  plugin.matchStrategy === "probe"

const extractors = {
  [BHADOO_SOURCE_ID]: extractBhadooGoogleDriveIndex,
  [GOOGLE_DRIVE_PUBLIC_FILES_SOURCE_ID]: extractGoogleDrivePublicLink,
  [DIRECT_MEDIA_SOURCE_ID]: extractDirectMedia,
  [ONEDRIVE_SOURCE_ID]: extractOneDriveIndex,
} satisfies Record<
  (typeof PLUGIN_DETAILS)[number]["id"],
  LynvoPluginDefinition["extract"]
>

const toPluginDefinition = (
  details: (typeof PLUGIN_DETAILS)[number]
): LynvoPluginDefinition => ({
  ...details,
  retry: DEFAULT_SOURCE_RETRY_POLICY,
  extract: extractors[details.id],
})

export const LYNVO_PLUGIN_CATALOG: ReadonlyArray<LynvoPluginDefinition> =
  PLUGIN_DETAILS.map(toPluginDefinition)

export const findLynvoPlugin = (
  targetUrl: string,
  pluginId?: string
): LynvoPluginDefinition | undefined =>
  pluginId
    ? LYNVO_PLUGIN_CATALOG.find((plugin) => plugin.id === pluginId)
    : (LYNVO_PLUGIN_CATALOG.find(
        (plugin) =>
          !isProbePlugin(plugin) &&
          plugin.matchers &&
          matchPluginServerUrl(targetUrl, plugin.matchers)
      ) ?? LYNVO_PLUGIN_CATALOG.find((plugin) => isProbePlugin(plugin)))

const toPluginMetadata = (
  {
    iconPath,
    retry: _retry,
    extract: _extract,
    ...plugin
  }: LynvoPluginDefinition,
  publicAssetOrigin?: string
): PluginMetadata =>
  publicAssetOrigin && iconPath
    ? { ...plugin, iconUrl: `${publicAssetOrigin}${iconPath}` }
    : plugin

export const createLynvoPluginServerManifest = (
  publicAssetOrigin?: string
): PluginServerManifest => ({
  protocolVersion: PROTOCOL_VERSION,
  pluginServerId: PLUGIN_SERVER_ID,
  displayName: PLUGIN_SERVER_NAME,
  homepage: "https://lynvo.dg02002.workers.dev",
  features: { basicAuth: true },
  plugins: LYNVO_PLUGIN_CATALOG.map((plugin) =>
    toPluginMetadata(plugin, publicAssetOrigin)
  ),
})

export const discoverLynvoPlugin = async (
  targetUrl: string
): Promise<string | undefined> => {
  try {
    const response = await fetchValidatedUpstream(targetUrl, {
      headers: { Accept: "text/html" },
    })
    if (!response.ok) {
      await response.body?.cancel()
      return undefined
    }
    const links = new Set<string>()
    await collectHtml(await readBoundedUpstreamText(response), {
      "a[href]": {
        element(anchor) {
          if (anchor.getAttribute("href") === ONEDRIVE_INDEX_REPOSITORY_URL) {
            links.add(ONEDRIVE_INDEX_REPOSITORY_URL)
          }
        },
      },
    })
    return links.size > 0 ? ONEDRIVE_SOURCE_ID : undefined
  } catch {
    return undefined
  }
}

export const extractWithLynvoPlugin = async (
  request: ExtractRequest,
  target: ExtractTarget,
  {
    signal,
    onFirstPages,
  }: Pick<SourceRequestContext, "signal" | "onFirstPages"> = {}
): Promise<ExtractSuccessResponse> => {
  if (target.kind !== "url") {
    throw new ProtocolError(
      "UNSUPPORTED_TARGET",
      "The managed Plugin Server does not resolve opaque resource IDs."
    )
  }

  const targetUrl = target.url
  const plugin = findLynvoPlugin(targetUrl, request.pluginId)
  if (!plugin) {
    throw new ProtocolError("UNSUPPORTED_URL", "No Plugin matches this link.")
  }
  const result = await plugin.extract({
    request,
    targetUrl,
    plugin,
    sourceRequestContext: {
      retry: plugin.retry,
      startedAtMs: Date.now(),
      signal,
      onFirstPages,
    },
  })
  return { ...result, pluginId: plugin.id }
}
