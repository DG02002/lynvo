import { getReducedVisualEffectsEnabled } from "~/lib/settings/reduced-visual-effects-preference"
interface NetworkNavigator extends Navigator {
  readonly connection?: {
    readonly saveData?: boolean
    readonly effectiveType?: string
    readonly downlink?: number
    readonly rtt?: number
  }
}

const getConnection = () => {
  const browser: NetworkNavigator | undefined = globalThis.navigator
  return browser?.connection
}

export const isDataSaverOn = (): boolean => getConnection()?.saveData === true

export const prefersLessData = (): boolean => {
  const connection = getConnection()
  if (!connection) {
    return false
  }
  const { saveData, effectiveType, downlink, rtt } = connection
  return (
    saveData === true ||
    effectiveType === "slow-2g" ||
    effectiveType === "2g" ||
    effectiveType === "3g" ||
    (downlink !== undefined && downlink <= 2) ||
    (rtt !== undefined && rtt >= 300)
  )
}

export const getLinkPreload = (): "intent" | "viewport" =>
  import.meta.env.SSR || getReducedVisualEffectsEnabled() || prefersLessData()
    ? "intent"
    : "viewport"
