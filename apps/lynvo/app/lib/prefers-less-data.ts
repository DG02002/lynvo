import { getReducedVisualEffectsEnabled } from "~/lib/settings/reduced-visual-effects-preference"
interface NetworkNavigator extends Navigator {
  readonly connection?: { readonly saveData?: boolean }
}

export const prefersLessData = (): boolean => {
  const { connection }: NetworkNavigator = navigator
  return connection?.saveData === true
}

export const getLinkPreload = (): "intent" | "viewport" =>
  import.meta.env.SSR || getReducedVisualEffectsEnabled() || prefersLessData()
    ? "intent"
    : "viewport"
