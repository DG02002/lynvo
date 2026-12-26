import { PLAYER_DEFINITIONS } from "~/lib/player-utils"

const PREVIEW_DIRECTORY = "/images/player-previews"

const PLAYER_PREVIEWS = new Map([
  ["just", `${PREVIEW_DIRECTORY}/just-player`],
  ["vlc", `${PREVIEW_DIRECTORY}/vlc-player`],
  ["mpv", `${PREVIEW_DIRECTORY}/mpv-player`],
  ["mx", `${PREVIEW_DIRECTORY}/mx-player`],
])

export const HOME_PLAYERS = PLAYER_DEFINITIONS.flatMap(
  ({ id, name, iconUrl }) => {
    const preview = PLAYER_PREVIEWS.get(id)
    return preview ? [{ id, name, iconUrl, preview }] : []
  }
)
