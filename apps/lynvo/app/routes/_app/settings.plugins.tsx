import { createFileRoute } from "@tanstack/react-router"

import { PluginsSettings } from "~/features/site/settings/plugins-settings"
import { preloadTabData } from "~/features/site/settings/settings-preload"
import { SettingsSection } from "~/features/site/settings/settings-section"
import { LYNVO_PLUGINS } from "~/lib/lynvo-plugins"

const PluginsSettingsRoute = () => {
  return (
    <SettingsSection title="Plugins" screenshotTarget="plugins-settings">
      <PluginsSettings
        lynvoPlugins={LYNVO_PLUGINS}
        requestOrigin={window.location.origin}
      />
    </SettingsSection>
  )
}

export const Route = createFileRoute("/_app/settings/plugins")({
  loader: preloadTabData("plugins"),
  component: PluginsSettingsRoute,
})
