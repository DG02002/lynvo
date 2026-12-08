import { DAY_MS } from "~shared/constants"

export const REALTIME_SESSION_REVOKED_CLOSE_CODE = 4001
export const REALTIME_RECONNECT_FAILURE_WINDOW_MS = 60 * 1_000
export const REALTIME_HEARTBEAT_INTERVAL_MS = 25_000
export const REALTIME_HEARTBEAT_TIMEOUT_MS = REALTIME_HEARTBEAT_INTERVAL_MS * 2
export const PLUGIN_SERVER_INTERNAL_ORIGIN = "https://plugin-server.internal"
export const PLUGIN_SERVER_REQUEST_TIMEOUT_MS = 50_000
// The managed Plugin Server's built-in Direct Media source id, as recorded in
// saved-link metadata.source.pluginId.
export const DIRECT_MEDIA_PLUGIN_ID = "direct-media"
export const OUTBOUND_HTTP_MAX_REDIRECTS = 3
export const OUTBOUND_HTTP_MAX_RESPONSE_BYTES = 5 * 1024 * 1024
export const OUTBOUND_HTTP_TIMEOUT_MS = 15_000
export const DOCS_SCROLL_OFFSET_PX = 112
export const DOCS_SCROLL_END_TOLERANCE_PX = 2
export const DEVICE_AUTH_STATUS_POLL_INTERVAL_MS = 2_000
export const VERSION_WATCH_INTERVAL_MS = 60_000
export const LINKS_REFETCH_DEBOUNCE_MS = 50
export const LINKS_OFFLINE_POLL_INTERVAL_MS = 25_000
export const SAVE_LIST_OLDER_AFTER_DAY_COUNT = 7
export const DATA_VERSION_RESPONSE_HEADER = "X-Lynvo-Data-Version"
export const MEDIA_ARTWORK_API_TIMEOUT_MS = 15_000
export const MEDIA_ARTWORK_BATCH_SIZE = 12
export const MEDIA_ARTWORK_FLUSH_DELAY_MS = 150
export const MEDIA_ARTWORK_SEARCH_DEBOUNCE_MS = 300
export const TMDB_SITE_URL = "https://www.themoviedb.org"
export const TMDB_LOGO_SHORT_SRC = "/images/tmdb-logo-blue-short.svg"
export const TMDB_IMAGE_BASE_URL = "https://image.tmdb.org/t/p"
export const MILLISECONDS_PER_SECOND = 1_000
export const TMDB_IMAGE_CARD_BASE_URL = "https://image.tmdb.org/t/p/w342"
export const TMDB_IMAGE_CARD_PREVIEW_BASE_URL = "https://image.tmdb.org/t/p/w92"
export const TMDB_IMAGE_DETAIL_BASE_URL = "https://image.tmdb.org/t/p/w780"
export const TMDB_IMAGE_DETAIL_PREVIEW_BASE_URL =
  "https://image.tmdb.org/t/p/w342"
export const TMDB_POSTER_SRC_WIDTHS_PX = [342, 500, 780] as const
export const TMDB_STILL_SRC_WIDTHS_PX = [300, 780, 1280] as const
// v11 refreshes results cached before work-level content certifications were
// available from the artwork Worker.
// v17 refreshes poster-only episode results cached before the episode-title
// fallback, which hid the episode stills TMDB has.
// v18 refreshes poster-only results cached for short episode titles such as
// "Wall", which the title fallback now matches.
export const MEDIA_ARTWORK_CACHE_VERSION = 18
export const MEDIA_ARTWORK_CACHE_STORAGE_PREFIX = `lynvo:media-artwork:v${MEDIA_ARTWORK_CACHE_VERSION}:`
export const MEDIA_ARTWORK_FOUND_TTL_MS = 30 * DAY_MS
export const MEDIA_ARTWORK_NOT_FOUND_TTL_MS = DAY_MS
export const CARD_MENU_LONG_PRESS_DURATION_MS = 500
export const CARD_MENU_LONG_PRESS_MOVEMENT_TOLERANCE_PX = 10
export const TOAST_AUTO_DISMISS_TIMEOUT_MS = 8_000
export const EXTRACTION_STATUS_ROTATION_INTERVAL_MS = 2_400
export const EXTRACTION_STATUS_MESSAGES = [
  "Checking the link…",
  "Working on the link…",
  "Reviewing the source…",
  "Looking for more details…",
  "Checking the results…",
  "Comparing the links…",
  "Gathering link details…",
  "Considering the results…",
  "Organizing the details…",
  "Putting the details together…",
  "Examining the information…",
  "Sorting the link details…",
  "Working through the results…",
  "Looking through the available links…",
  "Checking the saved link…",
  "Assessing the available information…",
] as const
export const FINDER_NAVIGATION_GESTURE_TRIGGER_DISTANCE_PX = 32
export const FINDER_NAVIGATION_GESTURE_RESET_DELAY_MS = 160
export const MOBILE_PRICING_CONTROLS_HEIGHT_PX = 112
export const MEDIA_FILENAME_MAX_EPISODE_DIGITS = 4
export const MEDIA_YEAR_MIN = 1900
export const MEDIA_YEAR_MAX = 2099

// Presses must read stronger than the hover tint. Every surface using this
// competes with a hover utility, and Tailwind orders :active after :hover,
// so this one class wins without per-surface overrides.
export const PRESS_TINT_CLASS = "active:bg-foreground/10"
/** The page's left and right gutter, shared so the header, footer and page content line up. */
export const PAGE_GUTTER_CLASS = "px-6 lg:px-8 xl:px-10"
