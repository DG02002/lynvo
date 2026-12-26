import { PLUGIN_DETAILS } from "@lynvo/lynvo-plugin-server/plugin-details"

import type { LynvoPlugin } from "~/features/site/settings/plugin-settings-data"

export const LYNVO_PLUGINS: ReadonlyArray<LynvoPlugin> = PLUGIN_DETAILS.map(
  (plugin) => {
    const credential = "credential" in plugin ? plugin.credential : undefined
    const iconPath = "iconPath" in plugin ? plugin.iconPath : undefined
    return {
      id: plugin.id,
      name: plugin.displayName,
      sourceUrl: plugin.homepage,
      icon: iconPath ? { url: `/lynvo-plugin-server-assets${iconPath}` } : {},
      description: plugin.description,
      supportsDomains: credential !== undefined,
      domainRequired: credential
        ? "Add the Plugin Domain. Optional Plugin Credentials are encrypted when saved."
        : "",
      credentialKind: credential?.kind,
      status: plugin.status,
      version: plugin.version,
    }
  }
)
