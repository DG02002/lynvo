import { createFileRoute } from "@tanstack/react-router"

import { useSettingsUser } from "~/features/site/settings/settings-route"
import { SettingsSection } from "~/features/site/settings/settings-section"
import { UsageSettings } from "~/features/site/settings/usage-settings"
import { LYNVO_PLUGINS } from "~/lib/lynvo-plugins"

const UsageSettingsRoute = () => {
  const user = useSettingsUser()
  return (
    <SettingsSection
      title="Usage"
      description="Track extraction usage within service limits."
      screenshotTarget="usage-settings"
    >
      <UsageSettings lynvoPlugins={LYNVO_PLUGINS} userId={user.id} />
    </SettingsSection>
  )
}

export const Route = createFileRoute("/_app/settings/usage")({
  component: UsageSettingsRoute,
})
