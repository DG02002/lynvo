import path from "node:path"

export const E2E_PORT = 5290
export const E2E_ORIGIN = `http://localhost:${E2E_PORT}`
export const E2E_STATE_DIRECTORY = path.resolve(
  import.meta.dirname,
  "../../.cache/e2e"
)
export const E2E_SESSION_FILE = path.join(E2E_STATE_DIRECTORY, "sessions.json")
export const E2E_USERS = [
  "e2e-shell",
  "e2e-share",
  "e2e-offline",
  "e2e-remote-control",
  "e2e-tv-folder",
  "e2e-tv-settings",
  "e2e-sign-out",
  "e2e-chunk",
  "e2e-slow-sign-out",
  "e2e-early-save",
  "e2e-early-typing",
  "e2e-leave-and-remove",
  "e2e-list-navigation",
  "e2e-gallery-layout",
  "e2e-early-gallery",
  "e2e-early-list",
  "e2e-list-layout",
  "e2e-season-layout",
  "e2e-refresh",
  "e2e-episodes",
  "e2e-folder-tabs",
  "e2e-quick",
  "e2e-instant",
  "e2e-settings",
  "e2e-settings-current-tab",
  "e2e-settings-tabs",
  "e2e-clipboard",
  "e2e-add-link",
  "e2e-touch-hold",
] as const
