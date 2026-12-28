import { createBrowserPreference } from "~/lib/browser-preference"

import type { EpisodeNamesOption } from "./episode-names-menu-item"

declare global {
  type FolderTitleDisplay = "episode" | "filename"
}

const preference = createBrowserPreference<FolderTitleDisplay>({
  key: "lynvo:settings:folder-title-display",
  fallback: "episode",
  parse: (raw) => (raw === "episode" || raw === "filename" ? raw : undefined),
})

interface FolderTitleDisplayState {
  readonly titleDisplay: FolderTitleDisplay
  readonly episodeNames?: EpisodeNamesOption
}

export const useFolderTitleDisplay = (
  canShowEpisodeNames: boolean
): FolderTitleDisplayState => {
  const titleDisplay = preference.use()
  if (!canShowEpisodeNames) {
    return { titleDisplay: "filename" }
  }
  const isShown = titleDisplay === "episode"
  return {
    titleDisplay,
    episodeNames: {
      isShown,
      onToggle: () => preference.set(isShown ? "filename" : "episode"),
    },
  }
}
