import React from "react"
import {
  isLynvoPluginServerId,
  LYNVO_PLUGIN_SERVER_ID,
} from "~shared/constants"

import { clearDismissedPluginDomainSuggestion } from "~/features/links/saved-link-interaction"
import { normalizePluginDomain } from "~/lib/plugin-domain"
import { useResource } from "~/lib/resource"

import { pluginSettingsCommands } from "./plugin-settings-interaction"
import type {
  CreatePluginDomainInput,
  PluginDomain,
} from "./plugin-settings-interaction"
import { pluginDomainsResource, reloadPlugins } from "./settings-data"
import { usePluginDomainDrafts } from "./use-plugin-domain-drafts"
import { usePluginSettingsOperations } from "./use-plugin-settings-operations"

const NO_DOMAINS: ReadonlyArray<PluginDomain> = []

export const usePluginDomainSettings = () => {
  const { data: allDomains = NO_DOMAINS } = useResource(pluginDomainsResource)
  const domains = React.useMemo(
    () =>
      allDomains.filter((domain) =>
        isLynvoPluginServerId(domain.pluginServerId)
      ),
    [allDomains]
  )
  const { domainDrafts, updateDomainDraft, clearDomainDraft, getDomainDraft } =
    usePluginDomainDrafts()
  const { domainOperations, run } = usePluginSettingsOperations(reloadPlugins)

  const addDomain = React.useCallback(
    async (pluginId: string) => {
      const draft = getDomainDraft(pluginId)
      const domain = draft.domain.trim()
      if (!domain) {
        return false
      }
      const didAdd = await run({
        key: pluginId,
        operation: () => {
          let input: CreatePluginDomainInput = {
            domain,
            pluginId,
          }
          if (draft.username) {
            input = { ...input, username: draft.username }
          }
          if (draft.password) {
            input = { ...input, password: draft.password }
          }
          return pluginSettingsCommands.createDomain(input)
        },
        messages: {
          success: "Plugin domain added",
          failure: "The domain couldn’t be added. Check it and try again.",
        },
      })
      if (didAdd) {
        clearDismissedPluginDomainSuggestion({
          domain: normalizePluginDomain(domain),
          pluginId,
          pluginServerId: LYNVO_PLUGIN_SERVER_ID,
        })
        clearDomainDraft(pluginId)
      }
      return didAdd
    },
    [clearDomainDraft, getDomainDraft, run]
  )

  const handleDeleteDomain = React.useCallback(
    async (domainId: string) => {
      const domain = domains.find((item) => item.id === domainId)
      const didDelete = await run({
        key: domainId,
        operation: () => pluginSettingsCommands.deleteDomain(domainId),
        messages: {
          success: "Plugin domain removed",
          failure: "The domain couldn’t be removed. Try again.",
        },
      })
      if (didDelete && domain) {
        clearDismissedPluginDomainSuggestion(domain)
      }
    },
    [domains, run]
  )

  const handleSetDomainCredential = React.useCallback(
    async (domainId: string, password: string, username?: string) =>
      await run({
        key: domainId,
        operation: () =>
          pluginSettingsCommands.setCredential(domainId, password, username),
        messages: {
          success: "Plugin password saved",
          failure: "The Plugin password couldn’t be saved. Try again.",
        },
      }),
    [run]
  )

  return {
    domains,
    domainDrafts,
    domainOperations,
    updateDomainDraft,
    addDomain,
    handleDeleteDomain,
    handleSetDomainCredential,
  }
}
