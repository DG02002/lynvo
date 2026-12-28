import { createFileRoute } from "@tanstack/react-router"

import { PlayerSettings } from "~/features/site/settings/player-settings"
import { SettingsSection } from "~/features/site/settings/settings-section"

const PlayerSettingsRoute = () => {
  return (
    <SettingsSection title="Player">
      <PlayerSettings />
    </SettingsSection>
  )
}

export const Route = createFileRoute("/_app/settings/player")({
  component: PlayerSettingsRoute,
})
