import { LYNVO_PLUGIN_SERVER_ID } from "~shared/constants"

import { client } from "~/lib/api/client"

import type { CustomPluginServerFormValues } from "./plugin-settings-schemas"

export interface PluginDomainDraft {
  readonly domain: string
  readonly username: string
  readonly password: string
  readonly isCredentialEnabled: boolean
}

export interface PluginDomain {
  id: string
  pluginServerId: string
  pluginId: string
  domain: string
  hasCredential: boolean
}

export interface CustomPluginServer {
  id: string
  baseUrl: string
  manifest: string
  enabled: boolean
  verificationStatus: string
  proxyEnabled: boolean
  lastManifestRefreshAt?: number | null
}

export interface CreatePluginDomainInput {
  readonly domain: string
  readonly pluginId: string
  readonly username?: string
  readonly password?: string
}

export interface PluginSettingsMutationResult {
  readonly success: boolean
}

export interface PluginSettingsOperation {
  readonly status: "pending" | "success" | "error"
  readonly error?: string
}

export const pluginSettingsCommands = {
  createDomain: async (input: CreatePluginDomainInput) =>
    await client.pluginDomains.create({
      payload: { ...input, pluginServerId: LYNVO_PLUGIN_SERVER_ID },
    }),
  deleteDomain: async (domainId: string) =>
    await client.pluginDomains.delete({ params: { domainId } }),
  setCredential: async (
    domainId: string,
    password: string,
    username?: string
  ) =>
    await client.pluginDomains.setCredential({
      params: { domainId },
      payload: username ? { password, username } : { password },
    }),
  createPluginServer: async (value: CustomPluginServerFormValues) =>
    await client.pluginServers.create({ payload: value }),
  deletePluginServer: async (pluginServerId: string) =>
    await client.pluginServers.delete({ params: { pluginServerId } }),
  togglePluginServer: async (pluginServerId: string, enabled: boolean) =>
    await client.pluginServers.toggle({
      params: { pluginServerId },
      payload: { enabled },
    }),
  refreshPluginServer: async (pluginServerId: string) =>
    await client.pluginServers.refresh({ params: { pluginServerId } }),
  setProxyProviderKey: async (token: string) =>
    await client.proxy.setKey({ payload: { token } }),
  togglePluginServerProxy: async (pluginServerId: string, enabled: boolean) =>
    await client.pluginServers.toggleProxy({
      params: { pluginServerId },
      payload: { enabled },
    }),
  refreshProxyProviderBalance: async () => await client.proxy.refreshBalance(),
}
