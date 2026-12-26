import { createFileRoute } from "@tanstack/react-router"

import { GeneralSettings } from "~/features/site/settings/general-settings"
import { SettingsSection } from "~/features/site/settings/settings-section"

const GeneralSettingsRoute = () => {
  return (
    <SettingsSection title="General">
      <GeneralSettings />
    </SettingsSection>
  )
}

export const Route = createFileRoute("/_app/settings/general")({
  component: GeneralSettingsRoute,
})
