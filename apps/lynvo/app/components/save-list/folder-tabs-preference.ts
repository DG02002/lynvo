import {
  createBrowserPreference,
  parseBooleanPreference,
} from "~/lib/browser-preference"

const preference = createBrowserPreference<boolean>({
  key: "lynvo:settings:folder-tabs",
  fallback: false,
  parse: parseBooleanPreference,
})

export const { set: setFolderTabs, use: useFolderTabs } = preference
