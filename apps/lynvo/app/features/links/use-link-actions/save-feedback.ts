import {
  SAVE_FAILED_VIBRATION_PATTERN,
  SAVE_START_VIBRATION_MS,
  SAVE_SUCCESS_VIBRATION_MS,
} from "./constants"

const vibrate = (pattern: number | Array<number>) => {
  try {
    if (globalThis.navigator !== undefined && navigator.vibrate) {
      navigator.vibrate(pattern)
    }
  } catch {
    return
  }
}

export const vibrateSaveStart = () => vibrate(SAVE_START_VIBRATION_MS)

export const vibrateSaveSuccess = () => vibrate(SAVE_SUCCESS_VIBRATION_MS)

export const vibrateSaveFailure = () => vibrate(SAVE_FAILED_VIBRATION_PATTERN)
