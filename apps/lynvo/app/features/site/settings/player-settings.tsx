import { Result, Schema } from "effect"
import { useCallback, useId } from "react"

import { Select, SelectItem, SelectValue } from "~/components/ui/select"
import { usePlayerPreferenceIdentity } from "~/context/player-preference-context"
import {
  clearAsyncResourceCache,
  useAsyncResource,
} from "~/hooks/use-async-resource"
import { PlayerIdSchema } from "~/lib/api-contracts"
import { PLAYER_DEFINITIONS } from "~/lib/player-utils"
import type { PlayerId } from "~/lib/player-utils"
import {
  loadCloudPlayerPreferences,
  saveCloudPlayerPreferences,
} from "~/lib/settings/player-preferences-api"
import { showErrorToast } from "~/lib/toast-notifications"
import { getUserFacingErrorMessage } from "~/lib/user-facing-error"

import { getSettingsDataCacheKey } from "./settings-data-cache"
import {
  SettingsPanel,
  SettingsList,
  SettingsRow,
  SettingsRowInfo,
  SettingsSelectContent,
  SettingsSelectTrigger,
} from "./settings-layout"
import { useRangePlayerPreferences } from "./use-range-player-preferences"

export const PlayerSettings = ({
  loadPlayerPreferences = loadCloudPlayerPreferences,
  savePlayerPreferences = saveCloudPlayerPreferences,
}: {
  loadPlayerPreferences?: typeof loadCloudPlayerPreferences
  savePlayerPreferences?: typeof saveCloudPlayerPreferences
} = {}) => {
  const playerPreferenceIdentity = usePlayerPreferenceIdentity()
  const playerCacheKey = playerPreferenceIdentity
    ? getSettingsDataCacheKey("player", playerPreferenceIdentity)
    : undefined
  const { data: cloudPreferencesData, reload } = useAsyncResource(
    () =>
      playerPreferenceIdentity
        ? loadPlayerPreferences()
        : Promise.resolve(undefined),
    [loadPlayerPreferences, playerPreferenceIdentity],
    {
      cacheKey: playerCacheKey,
    }
  )
  const cloudPreferences = cloudPreferencesData
  const updateCloudPreferences = useCallback(
    async (preferences: {
      rangeSupportedPlayerId?: PlayerId
      rangeUnsupportedPlayerId?: PlayerId
    }) => {
      await savePlayerPreferences(preferences)
      if (playerCacheKey) {
        clearAsyncResourceCache(playerCacheKey)
      }
      try {
        await reload()
      } catch (error) {
        showErrorToast({
          title: "Player settings were saved, but couldn’t be refreshed",
          description: getUserFacingErrorMessage(
            error,
            "Saved player settings couldn’t be refreshed. Try again."
          ),
        })
      }
    },
    [playerCacheKey, reload, savePlayerPreferences]
  )
  const {
    rangeSupportedPlayerId,
    rangeUnsupportedPlayerId,
    handleRangeSupportedChange,
    handleRangeUnsupportedChange,
  } = useRangePlayerPreferences({
    cloudPreferences,
    playerPreferenceIdentity,
    updateCloudPreferences,
  })

  const selectedRangeSupported = PLAYER_DEFINITIONS.find(
    (p) => p.id === rangeSupportedPlayerId
  )
  const selectedRangeUnsupported = PLAYER_DEFINITIONS.find(
    (p) => p.id === rangeUnsupportedPlayerId
  )
  const rangeSupportedLabelId = useId()
  const rangeUnsupportedLabelId = useId()
  const updateRangeSupportedPlayer = (value: string | null) => {
    const playerId = Schema.decodeUnknownResult(PlayerIdSchema)(value)
    if (Result.isSuccess(playerId)) {
      handleRangeSupportedChange(playerId.success)
    }
  }
  const updateRangeUnsupportedPlayer = (value: string | null) => {
    const playerId = Schema.decodeUnknownResult(PlayerIdSchema)(value)
    if (Result.isSuccess(playerId)) {
      handleRangeUnsupportedChange(playerId.success)
    }
  }

  return (
    <SettingsPanel>
      <SettingsList>
        <SettingsRow>
          <SettingsRowInfo
            label="Links with HTTP byte-range support"
            labelId={rangeSupportedLabelId}
            description="Use for links that let the player jump forward or backward."
          />
          <Select
            value={rangeSupportedPlayerId}
            onValueChange={updateRangeSupportedPlayer}
          >
            <SettingsSelectTrigger aria-labelledby={rangeSupportedLabelId}>
              <SelectValue>
                {selectedRangeSupported && (
                  <div className="flex items-center gap-2">
                    <img
                      src={selectedRangeSupported.iconUrl}
                      alt=""
                      className="size-5 rounded-sm object-cover shrink-0"
                    />
                    <span>{selectedRangeSupported.name}</span>
                  </div>
                )}
              </SelectValue>
            </SettingsSelectTrigger>
            <SettingsSelectContent align="end">
              {PLAYER_DEFINITIONS.map((player) => (
                <SelectItem key={player.id} value={player.id}>
                  <div className="flex items-center gap-2">
                    <img
                      src={player.iconUrl}
                      alt=""
                      className="size-5 rounded-sm object-cover shrink-0"
                    />
                    <span>{player.name}</span>
                  </div>
                </SelectItem>
              ))}
            </SettingsSelectContent>
          </Select>
        </SettingsRow>

        <SettingsRow>
          <SettingsRowInfo
            label="Links without HTTP byte-range support"
            labelId={rangeUnsupportedLabelId}
            description="Use for links that may not let the player jump forward or backward."
          />
          <Select
            value={rangeUnsupportedPlayerId}
            onValueChange={updateRangeUnsupportedPlayer}
          >
            <SettingsSelectTrigger aria-labelledby={rangeUnsupportedLabelId}>
              <SelectValue>
                {selectedRangeUnsupported && (
                  <div className="flex items-center gap-2">
                    <img
                      src={selectedRangeUnsupported.iconUrl}
                      alt=""
                      className="size-5 rounded-sm object-cover shrink-0"
                    />
                    <span>{selectedRangeUnsupported.name}</span>
                  </div>
                )}
              </SelectValue>
            </SettingsSelectTrigger>
            <SettingsSelectContent align="end">
              {PLAYER_DEFINITIONS.map((player) => (
                <SelectItem key={player.id} value={player.id}>
                  <div className="flex items-center gap-2">
                    <img
                      src={player.iconUrl}
                      alt=""
                      className="size-5 rounded-sm object-cover shrink-0"
                    />
                    <span>{player.name}</span>
                  </div>
                </SelectItem>
              ))}
            </SettingsSelectContent>
          </Select>
        </SettingsRow>
      </SettingsList>
    </SettingsPanel>
  )
}
