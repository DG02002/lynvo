import { createFileRoute } from "@tanstack/react-router"

import { ProxySettings } from "~/features/site/settings/proxy-settings"
import { preloadTabData } from "~/features/site/settings/settings-preload"
import { SettingsSection } from "~/features/site/settings/settings-section"

const ProxySettingsRoute = () => {
  return (
    <SettingsSection title="Proxy">
      <ProxySettings requestOrigin={window.location.origin} />
    </SettingsSection>
  )
}

export const Route = createFileRoute("/_app/settings/proxy")({
  loader: preloadTabData("proxy"),
  component: ProxySettingsRoute,
})
