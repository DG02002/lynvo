import type { PlayerPreferences } from "~shared/player-preferences"

import { changePlayerPreferences } from "~/lib/player-preferences-sync"
import { showErrorToast } from "~/lib/toast-notifications"
import { getUserFacingErrorMessage } from "~/lib/user-facing-error"

export const saveAccountPreference = async (
  change: PlayerPreferences
): Promise<void> => {
  try {
    await changePlayerPreferences(change)
  } catch (error) {
    showErrorToast({
      title: "Couldn’t save the setting",
      description: getUserFacingErrorMessage(
        error,
        "The setting couldn’t be saved. Try again."
      ),
    })
  }
}
