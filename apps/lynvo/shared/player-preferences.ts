import {
  choices,
  flag,
  list,
  optional,
  struct,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

import { videoQualitySchema } from "./video-quality"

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
  videoQualities: optional(list(videoQualitySchema)),
})

export type PlayerId = typeof playerIdSchema.Type
export type PlayerPreferences = typeof playerPreferencesSchema.Type
