import { useSyncExternalStore } from "react"

import { getIsTvBroAndroidTv } from "./client-profile"
import { subscribeToDevelopmentSettings } from "./development-settings"

const getViewTransitionEnabled = () => !getIsTvBroAndroidTv()

export const useIsTvBroAndroidTv = () =>
  useSyncExternalStore(
    subscribeToDevelopmentSettings,
    getIsTvBroAndroidTv,
    () => false
  )

export const useViewTransition = () =>
  useSyncExternalStore(
    subscribeToDevelopmentSettings,
    getViewTransitionEnabled,
    () => true
  )
