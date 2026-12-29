import type { PlayerPreferences } from "~shared/player-preferences"

import { client } from "./api/client"
import {
  getDefaultPlayerPreferences,
  getPlayerPreferences,
  setPlayerPreferences,
} from "./player-utils"

let pendingWrites = 0
let lastWrite: Promise<unknown> = Promise.resolve()

export const receivePlayerPreferences = (
  preferences: PlayerPreferences | undefined
): void => {
  if (preferences && pendingWrites === 0) {
    setPlayerPreferences(preferences, getDefaultPlayerPreferences())
  }
}

export const refreshPlayerPreferences = async (): Promise<void> => {
  receivePlayerPreferences(await client.settings.getPlayerPreferences())
}

export const changePlayerPreferences = (
  change: PlayerPreferences
): Promise<void> => {
  const previous = getPlayerPreferences()
  setPlayerPreferences(change)
  const changed = getPlayerPreferences()
  pendingWrites += 1
  const write = lastWrite.then(async () => {
    try {
      await client.settings.updatePlayerPreferences({ payload: change })
    } catch (error) {
      if (getPlayerPreferences() === changed) {
        setPlayerPreferences(previous)
      }
      throw error
    } finally {
      pendingWrites -= 1
    }
  })
  lastWrite = write.catch(() => undefined)
  return write
}
