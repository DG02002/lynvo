import {
  createBrowserPreference,
  parseBooleanPreference,
} from "~/lib/browser-preference"

const preference = createBrowserPreference<boolean>({
  key: "lynvo:settings:auto-save-all-links",
  fallback: true,
  parse: parseBooleanPreference,
})

export const setShouldAutoSaveAllLinks = preference.set
export const useShouldAutoSaveAllLinks = preference.use
