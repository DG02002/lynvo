import { createBrowserPreference } from "~/lib/browser-preference"

declare global {
  type FolderTitleDisplay = "episode" | "filename"
}

const preference = createBrowserPreference<FolderTitleDisplay | "">({
  key: "lynvo:settings:folder-title-display",
  fallback: "",
  parse: (raw) => (raw === "episode" || raw === "filename" ? raw : undefined),
})

export const useFolderTitleDisplay = (
  fallbackTitleDisplay: FolderTitleDisplay
): readonly [FolderTitleDisplay, () => void] => {
  const titleDisplay = preference.use() || fallbackTitleDisplay
  return [
    titleDisplay,
    () => preference.set(titleDisplay === "episode" ? "filename" : "episode"),
  ]
}
