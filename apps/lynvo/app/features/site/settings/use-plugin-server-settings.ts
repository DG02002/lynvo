import React from "react"

import { useResource } from "~/lib/resource"

import { pluginSettingsCommands } from "./plugin-settings-interaction"
import type { CustomPluginServer } from "./plugin-settings-interaction"
import type { CustomPluginServerFormValues } from "./plugin-settings-schemas"
import { pluginServersResource, reloadPlugins } from "./settings-data"
import { usePluginSettingsOperations } from "./use-plugin-settings-operations"

const ADD_FAILURE =
  "The Plugin Server couldn’t be added. Check its details and try again."
const MANIFEST_FRESHNESS_MS = 15 * 60 * 1000

const useStaleManifestRefresh = (
  pluginServers: ReadonlyArray<CustomPluginServer> | undefined,
  refreshPluginServer: (id: string, feedback?: boolean) => Promise<void>
): void => {
  const checkedServerIds = React.useRef(new Set<string>())
  React.useEffect(() => {
    for (const server of pluginServers ?? []) {
      const isStale =
        !server.lastManifestRefreshAt ||
        Date.now() - server.lastManifestRefreshAt >= MANIFEST_FRESHNESS_MS
      if (
        !checkedServerIds.current.has(server.id) &&
        (isStale || server.verificationStatus !== "verified")
      ) {
        checkedServerIds.current.add(server.id)
        void refreshPluginServer(server.id, false)
      }
    }
  }, [pluginServers, refreshPluginServer])
}

export const usePluginServerSettings = () => {
  const { data: pluginServers } = useResource(pluginServersResource)
  const { run } = usePluginSettingsOperations(reloadPlugins)

  const handleAddPluginServer = React.useCallback(
    async (value: CustomPluginServerFormValues) => {
      let problem = ADD_FAILURE
      const didAdd = await run({
        key: `create:${value.baseUrl}`,
        operation: () => pluginSettingsCommands.createPluginServer(value),
        messages: {
          success: "Plugin server added",
          failure: ADD_FAILURE,
        },
        target: "server",
        onFailure: (message) => {
          problem = message
        },
      })
      return didAdd ? null : problem
    },
    [run]
  )

  const handleDeletePluginServer = React.useCallback(
    async (id: string) => {
      await run({
        key: id,
        operation: () => pluginSettingsCommands.deletePluginServer(id),
        messages: {
          success: "Plugin server deleted",
          failure: "The Plugin Server couldn’t be deleted. Try again.",
        },
        target: "server",
      })
    },
    [run]
  )

  const handleTogglePluginServer = React.useCallback(
    async (id: string, enabled: boolean) => {
      await run({
        key: id,
        operation: () =>
          pluginSettingsCommands.togglePluginServer(id, !enabled),
        messages: {
          success: enabled ? undefined : "Plugin server enabled",
          failure: "The Plugin Server couldn’t be updated. Try again.",
        },
        target: "server",
      })
    },
    [run]
  )

  const handleRefreshPluginServer = React.useCallback(
    async (id: string, feedback = true) => {
      await run({
        key: `refresh:${id}`,
        operation: () => pluginSettingsCommands.refreshPluginServer(id),
        messages: {
          success: "Plugin server manifest refreshed",
          failure: "The Plugin Server couldn’t be refreshed. Try again.",
        },
        target: "server",
        feedback,
      })
    },
    [run]
  )

  useStaleManifestRefresh(pluginServers, handleRefreshPluginServer)

  return {
    pluginServers,
    handleAddPluginServer,
    handleDeletePluginServer,
    handleRefreshPluginServer,
    handleTogglePluginServer,
  }
}
