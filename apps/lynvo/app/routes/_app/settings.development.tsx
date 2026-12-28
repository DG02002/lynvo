import { createFileRoute, redirect } from "@tanstack/react-router"

import { DevelopmentSettings } from "~/features/site/settings/development-settings"
import { SettingsSection } from "~/features/site/settings/settings-section"

const DevelopmentSettingsRoute = () => (
  <SettingsSection
    title="Development"
    description="Testing controls for local development. These settings apply only to this browser."
  >
    <DevelopmentSettings />
  </SettingsSection>
)

export const Route = createFileRoute("/_app/settings/development")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) {
      throw redirect({ href: "/settings/general", replace: true })
    }
  },
  component: DevelopmentSettingsRoute,
})
