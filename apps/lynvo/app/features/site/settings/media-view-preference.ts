import { createBrowserPreference } from "~/lib/browser-preference"

export type MediaView = "list" | "gallery"

const parseMediaView = (raw: string): MediaView | undefined => {
  if (raw === "list") {
    return "list"
  }
  return raw === "gallery" || raw === "hybrid" ? "gallery" : undefined
}

const preference = createBrowserPreference<MediaView>({
  key: "lynvo:settings:media-view",
  fallback: "gallery",
  parse: parseMediaView,
})

export const setMediaView = preference.set
export const useMediaView = preference.use
export const getMediaView = preference.get
