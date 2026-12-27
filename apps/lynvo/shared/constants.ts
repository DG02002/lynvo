export const DAY_MS = 24 * 60 * 60 * 1000
export const LIBRARY_LIMIT_BYTES = 3 * 1024 * 1024
export const LIBRARY_LIMIT_LINKS = 1000
export const LINK_LIMIT_BYTES = 256 * 1024
export const LYNVO_PLUGIN_SERVER_ID = "lynvo:dev.lynvo.plugin-server"
export const MEDIA_FILENAME_MAX_EPISODE_DIGITS = 4
export const MEDIA_YEAR_MIN = 1900
export const MEDIA_YEAR_MAX = 2099

export const isLynvoPluginServerId = (pluginServerId: string | undefined) =>
  pluginServerId === LYNVO_PLUGIN_SERVER_ID
