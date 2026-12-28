import { createFileRoute } from "@tanstack/react-router"

import { AccountSettings } from "~/features/site/settings/account-settings"
import { useSettingsUser } from "~/features/site/settings/settings-route"
import { SettingsSection } from "~/features/site/settings/settings-section"

const AccountSettingsRoute = () => {
  const user = useSettingsUser()
  return (
    <SettingsSection title="Account">
      <AccountSettings user={user} />
    </SettingsSection>
  )
}

export const Route = createFileRoute("/_app/settings/account")({
  component: AccountSettingsRoute,
})
