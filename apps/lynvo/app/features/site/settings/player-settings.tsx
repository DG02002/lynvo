import { useId, useSyncExternalStore } from "react"
import type { PlayerPreferences } from "~shared/player-preferences"

import { PlayerOption } from "~/components/player-option"
import { Select, SelectItem, SelectValue } from "~/components/ui/select"
import { Switch } from "~/components/ui/switch"
import { changePlayerPreferences } from "~/lib/player-preferences-sync"
import {
  getDefaultPlayerPreferences,
  getPlayerPreferences,
  parsePlayerId,
  PLAYER_DEFINITIONS,
  subscribeToPlayerPreferences,
} from "~/lib/player-utils"
import type { PlayerDefinition, PlayerId } from "~/lib/player-utils"
import { showErrorToast } from "~/lib/toast-notifications"
import { getUserFacingErrorMessage } from "~/lib/user-facing-error"

import {
  SettingsPanel,
  SettingsList,
  SettingsRow,
  SettingsRowInfo,
  SettingsSelectContent,
  SettingsSelectTrigger,
} from "./settings-layout"

const PLAYER_ROWS: ReadonlyArray<{
  readonly preference: "rangeSupportedPlayerId" | "rangeUnsupportedPlayerId"
  readonly label: string
  readonly description: string
}> = [
  {
    preference: "rangeSupportedPlayerId",
    label: "Links with HTTP byte-range support",
    description: "Use for links that let the player jump forward or backward.",
  },
  {
    preference: "rangeUnsupportedPlayerId",
    label: "Links without HTTP byte-range support",
    description:
      "Use for links that may not let the player jump forward or backward.",
  },
]

const PlayerLabel = ({ player }: { player: PlayerDefinition }) => (
  <div className="flex items-center gap-2">
    <PlayerOption player={player} />
  </div>
)

const savePreference = async (change: PlayerPreferences): Promise<void> => {
  try {
    await changePlayerPreferences(change)
  } catch (error) {
    showErrorToast({
      title: "Couldn’t save the player setting",
      description: getUserFacingErrorMessage(
        error,
        "The player setting couldn’t be saved. Try again."
      ),
    })
  }
}

const PlayerRow = ({
  label,
  description,
  playerId,
  onChange,
}: {
  label: string
  description: string
  playerId: PlayerId
  onChange: (playerId: PlayerId) => void
}) => {
  const labelId = useId()
  const selected = PLAYER_DEFINITIONS.find(({ id }) => id === playerId)
  return (
    <SettingsRow>
      <SettingsRowInfo
        label={label}
        labelId={labelId}
        description={description}
      />
      <Select
        value={playerId}
        onValueChange={(value: string | null) => {
          const next = parsePlayerId(value)
          if (next) {
            onChange(next)
          }
        }}
      >
        <SettingsSelectTrigger aria-labelledby={labelId}>
          <SelectValue>
            {selected && <PlayerLabel player={selected} />}
          </SelectValue>
        </SettingsSelectTrigger>
        <SettingsSelectContent align="end">
          {PLAYER_DEFINITIONS.map((player) => (
            <SelectItem key={player.id} value={player.id}>
              <PlayerLabel player={player} />
            </SelectItem>
          ))}
        </SettingsSelectContent>
      </Select>
    </SettingsRow>
  )
}

export const PlayerSettings = () => {
  const autoPickLabelId = useId()
  const preferences = useSyncExternalStore(
    subscribeToPlayerPreferences,
    getPlayerPreferences,
    getDefaultPlayerPreferences
  )
  return (
    <SettingsPanel>
      <SettingsList>
        {PLAYER_ROWS.map(({ preference, label, description }) => (
          <PlayerRow
            key={preference}
            label={label}
            description={description}
            playerId={preferences[preference]}
            onChange={(playerId) =>
              void savePreference({ [preference]: playerId })
            }
          />
        ))}
        <SettingsRow>
          <SettingsRowInfo
            label="Pick the best server automatically"
            labelId={autoPickLabelId}
            description="When a file has several servers, check them and play the first one that works."
          />
          <Switch
            checked={preferences.autoPickServer}
            onCheckedChange={(autoPickServer) =>
              void savePreference({ autoPickServer })
            }
            aria-labelledby={autoPickLabelId}
          />
        </SettingsRow>
      </SettingsList>
    </SettingsPanel>
  )
}
