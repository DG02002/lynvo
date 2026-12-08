/** Shared by the card, its focus ring and its loading skeleton. */
export const GALLERY_CARD_RADIUS_CLASS = "rounded-xl sm:rounded-2xl"

export const GALLERY_GRID_CLASS =
  "stagger-children grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6"

export const GALLERY_IMAGE_SIZES =
  "(min-width: 1024px) 14vw, (min-width: 768px) 18vw, (min-width: 640px) 28vw, 45vw"

// One header shape for every immersive view (folder, season folder, group):
// back fills the side column, title next, episode toggle, menu pinned to the
// trailing column at every width (it stays flush right when no toggle shows).
export const SAVE_LIST_IMMERSIVE_HEADER_GRID_CLASS =
  "grid min-h-16 shrink-0 grid-cols-[4rem_minmax(0,1fr)_auto_4rem] items-stretch border-b bg-background p-0 md:grid-cols-[18rem_minmax(0,1fr)_auto_4rem] md:gap-0 lg:grid-cols-[22rem_minmax(0,1fr)_auto_4rem]"

export const SEASON_ARTWORK_ASIDE_CLASS =
  "border-b p-4 md:border-b-0 md:border-r md:p-6"

export const GALLERY_GROUP_CONTENT_CLASS =
  "flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain md:grid md:grid-cols-[18rem_minmax(0,1fr)] md:grid-rows-1 md:overflow-visible lg:grid-cols-[22rem_minmax(0,1fr)]"

export const GALLERY_GROUP_ARTWORK_SIZES =
  "(orientation: landscape) and (max-height: 36rem) calc(66.6667svh - 5.75rem), (min-width: 1024px) 19rem, (min-width: 768px) 15rem, 18rem"

export const GALLERY_GROUP_EPISODE_STILL_SLOT_CLASS = "block shrink-0"

export const SAVE_LIST_BROWSER_LAYOUT_CLASS = "save-list-browser-layout"

export const FINDER_FOLDER_CONTENT_GRID_CLASS =
  "grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[var(--save-list-browser-side-column-width)_minmax(0,1fr)] md:grid-rows-1"

export const MEDIA_LIST_EPISODE_STILL_SLOT_CLASS = "hidden shrink-0 md:block"

export const MEDIA_LIST_EPISODE_STILL_CLASS =
  "block w-full shrink-0 md:w-64 lg:w-96"

export const MEDIA_LIST_EPISODE_STILL_SIZES =
  "(min-width: 1024px) 24rem, (min-width: 768px) 16rem, calc(100vw - 1.5rem)"
