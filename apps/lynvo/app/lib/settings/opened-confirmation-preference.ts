import {
  createBrowserPreference,
  parseBooleanPreference,
} from "~/lib/browser-preference"

const preference = createBrowserPreference<boolean>({
  key: "lynvo:settings:ask-before-marking-as-watched",
  fallback: false,
  parse: parseBooleanPreference,
})

export const getShouldAskBeforeMarkingAsWatched = preference.get
export const setShouldAskBeforeMarkingAsWatched = preference.set
export const useShouldAskBeforeMarkingAsWatched = preference.use
