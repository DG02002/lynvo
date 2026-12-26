import { requireNodeIdentity } from "./models.js"
import type {
  ExtractRequest,
  ExtractTarget,
  LynvoManifestExtension,
  PluginMetadata,
  PluginServerManifest,
  PluginServerMatcher,
} from "./models.js"
import { lynvoPluginCatalogSchema } from "./schemas.js"

const matchesGlob = (
  pattern: string,
  input: string,
  segmentOnly: boolean
): boolean => {
  const value = input.toLowerCase()
  const glob = pattern.toLowerCase()
  const reachable = new Uint8Array(value.length + 1)
  reachable[0] = 1
  for (let i = 0; i < glob.length; i += 1) {
    const token = glob[i]
    if (token === "*") {
      const recursive = glob[i + 1] === "*"
      if (recursive) {
        i += 1
      }
      for (let end = 1; end <= value.length; end += 1) {
        if (recursive || !segmentOnly || value[end - 1] !== "/") {
          reachable[end] ||= reachable[end - 1]
        }
      }
    } else {
      for (let end = value.length; end > 0; end -= 1) {
        reachable[end] = value[end - 1] === token ? reachable[end - 1] : 0
      }
      reachable[0] = 0
    }
  }
  return reachable[value.length] === 1
}

const matchesPluginServerMatcher = (
  parsedUrl: URL,
  matcher: PluginServerMatcher
): boolean => {
  const { hostname, pathname, protocol } = parsedUrl
  const scheme = protocol.replace(":", "")
  const schemes = new Set(matcher.schemes ?? ["https"])
  if (!schemes.has(scheme)) {
    return false
  }

  const normalizedHostname = hostname.toLowerCase()
  const hosts = new Set(matcher.hosts.map((host) => host.toLowerCase()))
  const matchesHost =
    hosts.has(normalizedHostname) ||
    Boolean(
      matcher.hostPatterns?.some((pattern) =>
        matchesGlob(pattern, normalizedHostname, false)
      )
    )
  if (!matchesHost) {
    return false
  }

  const pathPatterns = matcher.pathPatterns ?? ["/**"]
  return pathPatterns.some((pattern) => matchesGlob(pattern, pathname, true))
}

export const matchPluginServerUrl = (
  targetUrl: string,
  matchers: ReadonlyArray<PluginServerMatcher>
): boolean => {
  try {
    const parsedUrl = new URL(targetUrl)
    return matchers.some((matcher) =>
      matchesPluginServerMatcher(parsedUrl, matcher)
    )
  } catch {
    return false
  }
}

export const getExtractTarget = (request: ExtractRequest): ExtractTarget => {
  if (request.input.kind === "source") {
    return { kind: "url", url: request.input.sourceUrl }
  }

  const identity = requireNodeIdentity(request.input)
  if (identity.nodeUrl !== undefined) {
    return { kind: "url", url: identity.nodeUrl }
  }
  return { kind: "resourceId", resourceId: identity.resourceId }
}

const readLynvoExtension = ({ extensions }: PluginServerManifest) =>
  "lynvo" in extensions ? extensions.lynvo : undefined
export const getLynvoManifestExtension = (
  manifest: PluginServerManifest
): LynvoManifestExtension => {
  const extension = readLynvoExtension(manifest)
  const result = lynvoPluginCatalogSchema.decode(extension)
  return result.ok ? result.success : { plugins: [] }
}

export const getMatchedPlugin = (
  manifest: PluginServerManifest,
  targetUrl: string
): PluginMetadata | undefined => {
  const extension = getLynvoManifestExtension(manifest)
  return extension.plugins?.find((source) => {
    if (source.matchers && matchPluginServerUrl(targetUrl, source.matchers)) {
      return true
    }

    let host: string
    try {
      host = new URL(targetUrl).hostname.toLowerCase()
    } catch {
      return false
    }

    return source.hosts.some((sourceHost) => sourceHost.toLowerCase() === host)
  })
}

export const canPluginServerAttemptUrl = (
  manifest: PluginServerManifest,
  targetUrl: string,
  pluginId?: string
): boolean => {
  if (matchPluginServerUrl(targetUrl, manifest.matchers)) {
    return true
  }
  const plugins = getLynvoManifestExtension(manifest).plugins ?? []
  return pluginId
    ? plugins.some((plugin) => plugin.id === pluginId)
    : plugins.some((plugin) => plugin.matchStrategy === "probe")
}

export const canPluginServerAttemptTarget = (
  manifest: PluginServerManifest,
  target: ExtractTarget,
  pluginId?: string
): boolean => {
  if (target.kind === "resourceId") {
    if (pluginId) {
      return (getLynvoManifestExtension(manifest).plugins ?? []).some(
        (plugin) => plugin.id === pluginId
      )
    }
    return true
  }

  return canPluginServerAttemptUrl(manifest, target.url, pluginId)
}
