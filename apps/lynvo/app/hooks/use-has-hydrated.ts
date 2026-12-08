import { useSyncExternalStore } from "react"

const subscribeToHydration = () => () => undefined
const getHydratedSnapshot = () => true
const getServerHydratedSnapshot = () => false

/** False while rendering on the server and during hydration, true after. */
export const useHasHydrated = (): boolean =>
  useSyncExternalStore(
    subscribeToHydration,
    getHydratedSnapshot,
    getServerHydratedSnapshot
  )
