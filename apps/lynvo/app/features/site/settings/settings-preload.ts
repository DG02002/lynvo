import type { SettingsDataTab } from "./settings-data"

export const preloadTabData = (tab: SettingsDataTab) => (): void => {
  void import("./settings-data").then(({ loadTabData }) => loadTabData(tab))
}
