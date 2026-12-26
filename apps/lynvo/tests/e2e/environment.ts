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
  "e2e-sign-out",
  "e2e-chunk",
] as const
