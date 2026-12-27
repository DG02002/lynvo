import React from "react"

import type { ProxyProviderState } from "~/lib/api-contracts"
import { isProxyTokenRemoval } from "~/lib/plugin-server-proxy"
import { useResource } from "~/lib/resource"

import { pluginSettingsCommands } from "./plugin-settings-interaction"
import { pluginServersResource, proxyProviderResource } from "./settings-data"
import { usePluginSettingsOperations } from "./use-plugin-settings-operations"

const NO_PROXY_PROVIDER: ProxyProviderState = {
  provider: "scrape-do",
  hasKey: false,
  balanceRemaining: null,
  balanceLimit: null,
  balanceCheckedAt: null,
}

const reloadProxySettings = async (): Promise<void> => {
  await Promise.all([
    pluginServersResource.reload(),
    proxyProviderResource.reload(),
  ])
}

export const useProxySettings = () => {
  const { data: pluginServers } = useResource(pluginServersResource)
  const { data: proxyProvider, isLoading } = useResource(proxyProviderResource)
  const { serverOperations, run } =
    usePluginSettingsOperations(reloadProxySettings)

  const setProxyProviderKey = React.useCallback(
    async (token: string) =>
      await run({
        key: "proxy-key:scrape-do",
        operation: () => pluginSettingsCommands.setProxyProviderKey(token),
        messages: {
          failure: isProxyTokenRemoval(token)
            ? "The proxy key couldn’t be removed. Try again."
            : "The proxy key couldn’t be saved. Try again.",
        },
        target: "server",
      }),
    [run]
  )

  const refreshProxyProviderBalance = React.useCallback(
    async () =>
      await run({
        key: "proxy-balance:scrape-do",
        operation: () => pluginSettingsCommands.refreshProxyProviderBalance(),
        messages: {
          failure: "The proxy balance couldn’t be refreshed. Try again.",
        },
        target: "server",
      }),
    [run]
  )

  const handleTogglePluginServerProxy = React.useCallback(
    async (id: string, enabled: boolean) => {
      await run({
        key: `proxy-toggle:${id}`,
        operation: () =>
          pluginSettingsCommands.togglePluginServerProxy(id, !enabled),
        messages: {
          failure: "The proxy setting couldn’t be updated. Try again.",
        },
        target: "server",
      })
    },
    [run]
  )

  return {
    pluginServers,
    proxyProvider: proxyProvider ?? NO_PROXY_PROVIDER,
    proxyProviderIsLoading: proxyProvider === undefined && isLoading,
    setProxyProviderKey,
    handleTogglePluginServerProxy,
    refreshProxyProviderBalance,
    serverOperations,
  }
}
