import { requireNodeIdentity } from "./models.js"
import type {
  ExtractRequest,
  ExtractTarget,
  PluginMetadata,
  PluginServerManifest,
  PluginServerMatcher,
} from "./models.js"

const matchesGlob = (
  pattern: string,
  input: string,
  segmentOnly: boolean
): boolean => {
  const value = input.toLowerCase()
  const glob = pattern.toLowerCase()
  const reachable = new Uint8Array(value.length + 1)
  reachable[0] = 1
  for (let index = 0; index < glob.length; index += 1) {
    const token = glob[index]
    if (token === "*") {
      const recursive = glob[index + 1] === "*"
      if (recursive) {
        index += 1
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

export const getMatchedPlugin = (
  { plugins }: PluginServerManifest,
  targetUrl: string
): PluginMetadata | undefined =>
  plugins.find(
    ({ status, matchers }) =>
      status !== "down" && matchPluginServerUrl(targetUrl, matchers ?? [])
  )

export const canPluginServerAttemptUrl = (
  manifest: PluginServerManifest,
  targetUrl: string,
  pluginId?: string
): boolean =>
  (!pluginId && getMatchedPlugin(manifest, targetUrl) !== undefined) ||
  manifest.plugins.some(
    ({ id, matchStrategy, status }) =>
      status !== "down" &&
      (pluginId ? id === pluginId : matchStrategy === "probe")
  )

export const canPluginServerAttemptTarget = (
  manifest: PluginServerManifest,
  target: ExtractTarget,
  pluginId?: string
): boolean => {
  if (target.kind === "url") {
    return canPluginServerAttemptUrl(manifest, target.url, pluginId)
  }
  return manifest.plugins.some(
    ({ id, status }) => status !== "down" && (!pluginId || id === pluginId)
  )
}
