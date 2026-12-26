import {
  collectHtml,
  matchPluginServerUrl,
  ProtocolError,
} from "@dg02002/lynvo-plugin-server-protocol"
import type {
  PluginServerManifest,
  PluginMetadata,
  ExtractSuccessResponse,
  ExtractRequest,
  ExtractTarget,
  DiscoverResponse,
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

const DOCS_SEED_PROXY_PLUGIN_IDS = new Set([
  BHADOO_SOURCE_ID,
  ONEDRIVE_SOURCE_ID,
])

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

export const createLynvoPluginServerManifest = (
  publicAssetOrigin?: string,
  options: {
    readonly docsSeedProxyFixture?: boolean
    readonly displayName?: string
  } = {}
): PluginServerManifest => {
  const { docsSeedProxyFixture = false, displayName } = options
  const plugins = LYNVO_PLUGIN_CATALOG.map((plugin): PluginMetadata => {
    const publishedMatchers = isProbePlugin(plugin)
      ? undefined
      : plugin.matchers
    const base = {
      id: plugin.id,
      displayName: plugin.displayName,
      description: plugin.description,
      homepage: plugin.homepage,
      hasIcon: Boolean(publicAssetOrigin && plugin.iconPath),
      status: plugin.status,
      version: plugin.version,
      matchStrategy: plugin.matchStrategy ?? "static",
      hosts: publishedMatchers?.flatMap((matcher) => matcher.hosts) ?? [],
    }
    const withMatchers = publishedMatchers
      ? { ...base, matchers: publishedMatchers }
      : base
    const withIconUrl =
      publicAssetOrigin && plugin.iconPath
        ? {
            ...withMatchers,
            iconUrl: `${publicAssetOrigin}${plugin.iconPath}`,
          }
        : withMatchers
    const withCredential = plugin.credential
      ? { ...withIconUrl, credential: plugin.credential }
      : withIconUrl
    return docsSeedProxyFixture && DOCS_SEED_PROXY_PLUGIN_IDS.has(plugin.id)
      ? {
          ...withCredential,
          proxyCreditUsage: "Demo estimate: 2 credits per Extraction.",
        }
      : withCredential
  })
  const lynvoExtension = docsSeedProxyFixture
    ? { plugins, proxyProvider: "scrape-do" as const }
    : { plugins }

  return {
    protocolVersion: "1.0",
    pluginServerId: PLUGIN_SERVER_ID,
    displayName: displayName?.trim() || PLUGIN_SERVER_NAME,
    homepage: "https://lynvo.dg02002.workers.dev",
    auth: { type: "bearer" },
    usage: { endpoint: "/usage" },
    matchers: LYNVO_PLUGIN_CATALOG.filter(
      (plugin) => !isProbePlugin(plugin)
    ).flatMap((plugin) => plugin.matchers ?? []),
    features: {
      password: true,
      lazyNodes: true,
      basicAuth: true,
      discovery: true,
    },
    extensions: { lynvo: lynvoExtension },
  }
}

export const discoverLynvoPlugin = async (
  targetUrl: string
): Promise<DiscoverResponse> => {
  const plugin = LYNVO_PLUGIN_CATALOG.find(
    (candidate) =>
      candidate.discovery &&
      candidate.matchers &&
      matchPluginServerUrl(targetUrl, candidate.matchers)
  )
  if (plugin?.discovery) {
    return {
      matched: true,
      pluginId: plugin.id,
      confidence: plugin.discovery.confidence,
    }
  }

  try {
    const response = await fetchValidatedUpstream(targetUrl, {
      headers: { Accept: "text/html" },
    })
    if (!response.ok) {
      await response.body?.cancel()
      return { matched: false }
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
    if (links.size > 0) {
      return {
        matched: true,
        pluginId: ONEDRIVE_SOURCE_ID,
        confidence: "verified",
      }
    }
  } catch {
    return { matched: false }
  }

  return { matched: false }
}

export const extractWithLynvoPlugin = async (
  request: ExtractRequest,
  target: ExtractTarget,
  {
    publicAssetOrigin,
    signal,
    onFirstPages,
  }: { publicAssetOrigin?: string } & Pick<
    SourceRequestContext,
    "signal" | "onFirstPages"
  > = {}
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
  // One start time makes request retries share the extraction's total budget.
  return plugin.extract({
    request,
    targetUrl,
    plugin,
    publicAssetOrigin,
    sourceRequestContext: {
      retry: plugin.retry,
      startedAtMs: Date.now(),
      signal,
      onFirstPages,
    },
  })
}
