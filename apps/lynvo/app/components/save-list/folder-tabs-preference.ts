import {
  createBrowserPreference,
  parseBooleanPreference,
} from "~/lib/browser-preference"

const preference = createBrowserPreference<boolean>({
  key: "lynvo:settings:folder-tabs",
  fallback: true,
  parse: parseBooleanPreference,
})

export const {
  get: getFolderTabs,
  set: setFolderTabs,
  use: useFolderTabs,
} = preference
