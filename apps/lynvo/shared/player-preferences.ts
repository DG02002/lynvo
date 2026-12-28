import {
  choices,
  flag,
  optional,
  struct,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

export const playerIdSchema = choices([
  "just",
  "vlc",
  "mpv",
  "mx",
  "mx-pro",
]).map((id) => (id === "mx-pro" ? "mx" : id))

export const playerPreferencesSchema = struct({
  rangeSupportedPlayerId: optional(playerIdSchema),
  rangeUnsupportedPlayerId: optional(playerIdSchema),
  autoPickServer: optional(flag),
})

export type PlayerId = typeof playerIdSchema.Type
export type PlayerPreferences = typeof playerPreferencesSchema.Type
