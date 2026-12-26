import { createFileRoute } from "@tanstack/react-router"

import { useSettingsUser } from "~/features/site/settings/settings-route"
import { SettingsSection } from "~/features/site/settings/settings-section"
import { StorageSettings } from "~/features/site/settings/storage-settings"

const StorageSettingsRoute = () => {
  const user = useSettingsUser()
  return (
    <SettingsSection title="Storage">
      <StorageSettings userId={user.id} />
    </SettingsSection>
  )
}

export const Route = createFileRoute("/_app/settings/storage")({
  component: StorageSettingsRoute,
})
