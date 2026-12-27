import { createFileRoute } from "@tanstack/react-router"

import { preloadTabData } from "~/features/site/settings/settings-preload"
import { SettingsSection } from "~/features/site/settings/settings-section"
import { UsageSettings } from "~/features/site/settings/usage-settings"

const UsageSettingsRoute = () => {
  return (
    <SettingsSection
      title="Usage"
      description="Track extraction usage within service limits."
      screenshotTarget="usage-settings"
    >
      <UsageSettings />
    </SettingsSection>
  )
}

export const Route = createFileRoute("/_app/settings/usage")({
  loader: preloadTabData("usage"),
  component: UsageSettingsRoute,
})
