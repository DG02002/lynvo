import {
  collectHtml,
  matchPluginServerUrl,
  ProtocolError,
} from "@dg02002/lynvo-plugin-server-protocol"
import type {
  PluginServerManifest,
  PluginServerMatcher,
  PluginMetadata,
  ExtractSuccessResponse,
  ExtractRequest,
  ExtractTarget,
  DiscoverResponse,
} from "@dg02002/lynvo-plugin-server-protocol"

import {
  BHADOO_SOURCE_ID,
  BHADOO_SOURCE_IMPLEMENTATION_VERSION,
  BHADOO_FALLBACK_PATH,
  DIRECT_MEDIA_SOURCE_ID,
  PLUGIN_SERVER_ID,
  PLUGIN_SERVER_NAME,
  GOOGLE_DRIVE_PUBLIC_FILES_SOURCE_ID,
  ONEDRIVE_SOURCE_ID,
  SOURCE_IMPLEMENTATION_VERSION,
} from "./constants"
import type {
  LynvoPluginDefinition,
  SourceRequestContext,
} from "./plugin-adapter"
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

const bhadooMatchers: Array<PluginServerMatcher> = [
  {
    hosts: ["drive.example.invalid"],
    hostPatterns: ["*"],
    pathPatterns: ["/0:/**", BHADOO_FALLBACK_PATH],
    schemes: ["https"],
  },
]

const googleDrivePublicFileMatchers: Array<PluginServerMatcher> = [
  {
    hosts: ["drive.google.com"],
    pathPatterns: ["/file/d/**", "/drive/folders/**"],
    schemes: ["https"],
  },
]

export const LYNVO_PLUGIN_CATALOG: Array<LynvoPluginDefinition> = [
  {
    id: BHADOO_SOURCE_ID,
    displayName: "Bhadoo’s Google Drive Index",
    description:
      "Extracts playable files and unresolved items from Bhadoo Google Drive Index deployments.",
    homepage: "https://gitlab.com/GoogleDriveIndex/Google-Drive-Index",
    iconPath: "/icons/sources/bhadoo-cloud.svg",
    status: "active",
    version: BHADOO_SOURCE_IMPLEMENTATION_VERSION,
    retry: DEFAULT_SOURCE_RETRY_POLICY,
    matchers: bhadooMatchers,
    credential: { kind: "http-basic", scope: "domain", required: false },
    discovery: { confidence: "pattern" },
    extract: extractBhadooGoogleDriveIndex,
  },
  {
    id: GOOGLE_DRIVE_PUBLIC_FILES_SOURCE_ID,
    displayName: "Google Drive Public Folders & Files",
    description:
      "Extracts public Google Drive files and folders shared with anyone who has the link.",
    homepage: "https://drive.google.com",
    iconPath: "/icons/sources/google-drive-public-files.webp",
    status: "active",
    version: SOURCE_IMPLEMENTATION_VERSION,
    retry: DEFAULT_SOURCE_RETRY_POLICY,
    matchers: googleDrivePublicFileMatchers,
    extract: extractGoogleDrivePublicLink,
  },
  {
    id: DIRECT_MEDIA_SOURCE_ID,
    displayName: "Direct Media",
    description: "Validates and opens direct audio and video URLs.",
    homepage: "https://lynvo.dg02002.workers.dev",
    iconPath: "/icons/sources/direct-media.webp",
    status: "active",
    version: SOURCE_IMPLEMENTATION_VERSION,
    retry: DEFAULT_SOURCE_RETRY_POLICY,
    matchStrategy: "probe",
    extract: extractDirectMedia,
  },
  {
    id: ONEDRIVE_SOURCE_ID,
    displayName: "Spencerwooo’s OneDrive Vercel Index",
    description:
      "Extracts playable files and unresolved items from OneDrive Vercel Index deployments.",
    homepage: "https://github.com/spencerwooo/onedrive-vercel-index",
    iconPath: "/icons/sources/onedrive-index.webp",
    status: "active",
    version: SOURCE_IMPLEMENTATION_VERSION,
    retry: DEFAULT_SOURCE_RETRY_POLICY,
    matchStrategy: "probe",
    credential: { kind: "domain-password", scope: "domain", required: false },
    extract: extractOneDriveIndex,
  },
]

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
