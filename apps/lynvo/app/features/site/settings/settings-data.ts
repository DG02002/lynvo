import { client } from "~/lib/api/client"
import { LYNVO_PLUGINS } from "~/lib/lynvo-plugins"
import { createResource } from "~/lib/resource"
import { readStorageSettings } from "~/lib/settings/storage-http"
import { readUsageSnapshot } from "~/lib/usage/usage-read-adapters"

export const pluginServersResource = createResource(
  () => client.pluginServers.list(),
  "plugin-servers"
)
export const pluginDomainsResource = createResource(
  () => client.pluginDomains.list(),
  "plugin-domains"
)
export const proxyProviderResource = createResource(
  () => client.proxy.state(),
  "proxy"
)
export const usageResource = createResource(
  () => readUsageSnapshot({ lynvoPlugins: LYNVO_PLUGINS }),
  "usage"
)
export const storageResource = createResource(readStorageSettings, "storage")
export const sessionsResource = createResource(
  () => client.settings.listSessions(),
  "sessions"
)

const RESOURCES_BY_TAB = {
  plugins: [pluginServersResource, pluginDomainsResource],
  proxy: [pluginServersResource, proxyProviderResource],
  security: [sessionsResource],
  storage: [storageResource],
  usage: [usageResource],
} as const

export type SettingsDataTab = keyof typeof RESOURCES_BY_TAB

export const loadTabData = (tab: SettingsDataTab): void => {
  for (const resource of RESOURCES_BY_TAB[tab]) {
    void resource.refresh()
  }
}

export const reloadPlugins = async (): Promise<void> => {
  await Promise.all([
    pluginServersResource.reload(),
    pluginDomainsResource.reload(),
  ])
}
