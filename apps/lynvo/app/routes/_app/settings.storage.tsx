import { createFileRoute } from "@tanstack/react-router"

import { preloadTabData } from "~/features/site/settings/settings-preload"
import { SettingsSection } from "~/features/site/settings/settings-section"
import { StorageSettings } from "~/features/site/settings/storage-settings"

const StorageSettingsRoute = () => {
  return (
    <SettingsSection title="Storage">
      <StorageSettings />
    </SettingsSection>
  )
}

export const Route = createFileRoute("/_app/settings/storage")({
  loader: preloadTabData("storage"),
  component: StorageSettingsRoute,
})
