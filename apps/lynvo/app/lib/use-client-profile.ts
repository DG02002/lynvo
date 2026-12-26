import { useSyncExternalStore } from "react"

import { getIsTvBroAndroidTv } from "./client-profile"
import { subscribeToDevelopmentSettings } from "./development-settings"

export const useIsTvBroAndroidTv = () =>
  useSyncExternalStore(
    subscribeToDevelopmentSettings,
    getIsTvBroAndroidTv,
    () => false
  )
