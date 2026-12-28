import { parsePluginServerManifestContract } from "@dg02002/lynvo-plugin-server-protocol"
import type {
  PluginMetadata,
  PluginServerManifest,
} from "@dg02002/lynvo-plugin-server-protocol"

import type { SupportedProxyProvider } from "~/lib/plugin-server-proxy"

export interface PluginServerManifestView {
  name: string
  hosts: string
  proxyProvider?: SupportedProxyProvider
  plugins: Array<PluginMetadata>
}

const getPluginHosts = ({ matchers }: PluginMetadata): Array<string> =>
  matchers?.flatMap(({ hosts }) => hosts) ?? []

export const getPluginProjectUrl = (
  plugin: PluginMetadata
): string | undefined => {
  const [host] = getPluginHosts(plugin)
  return plugin.homepage ?? (host && `https://${host}`)
}

const parsePluginServerManifestForDisplay = (
  value: string
): PluginServerManifest | null => {
  try {
    const parsed: unknown = JSON.parse(value)
    const result = parsePluginServerManifestContract(parsed)
    return result.ok ? (result.value ?? null) : null
  } catch {
    return null
  }
}

const resolvePluginIconUrl = (
  iconUrl: string | undefined,
  requestOrigin?: string
): string | undefined => {
  if (!iconUrl || !requestOrigin) {
    return iconUrl
  }

  const icon = new URL(iconUrl)
  if (
    icon.hostname !== "localhost" &&
    icon.hostname !== "127.0.0.1" &&
    icon.hostname !== "[::1]"
  ) {
    return iconUrl
  }

  icon.hostname = new URL(requestOrigin).hostname
  return icon.href
}

export const getPluginServerManifestView = (
  manifestValue: string,
  requestOrigin?: string
): PluginServerManifestView => {
  const manifest = parsePluginServerManifestForDisplay(manifestValue)
  const plugins = manifest?.plugins ?? []

  return {
    name: manifest?.displayName ?? "Unknown",
    hosts: plugins.flatMap(getPluginHosts).join(", ") || "None",
    proxyProvider: manifest?.proxyProvider,
    plugins: plugins.map((source) =>
      Object.assign({}, source, {
        iconUrl: resolvePluginIconUrl(
          source.iconUrl?.replace(/\.png(?=$|[?#])/, ".webp"),
          requestOrigin
        ),
      })
    ),
  }
}
