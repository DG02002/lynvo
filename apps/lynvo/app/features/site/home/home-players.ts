import { getAvifSrcSet } from "~/lib/avif"
import { PLAYER_DEFINITIONS } from "~/lib/player-utils"

const PREVIEW_DIRECTORY = "/images/player-previews"

export const PLAYER_PREVIEW_SIZES = "(min-width: 64rem) 54rem, 90vw"

const PLAYER_PREVIEWS = new Map([
  ["just", { stem: `${PREVIEW_DIRECTORY}/just-player`, width: 1280 }],
  ["vlc", { stem: `${PREVIEW_DIRECTORY}/vlc-player`, width: 1600 }],
  ["mpv", { stem: `${PREVIEW_DIRECTORY}/mpv-player`, width: 1600 }],
  ["mx", { stem: `${PREVIEW_DIRECTORY}/mx-player`, width: 1600 }],
])

export const HOME_PLAYERS = PLAYER_DEFINITIONS.flatMap(
  ({ id, name, iconUrl }) => {
    const preview = PLAYER_PREVIEWS.get(id)
    return preview
      ? [
          {
            id,
            name,
            iconUrl,
            preview: `${preview.stem}.webp`,
            previewAvif: getAvifSrcSet(preview.stem, preview.width),
          },
        ]
      : []
  }
)
