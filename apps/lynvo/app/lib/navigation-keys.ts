export const NAV_KEY_SEPARATOR = "\n"
export const joinNavKey = (parent: string, child: string) =>
  parent + NAV_KEY_SEPARATOR + child
export const getRootNavKey = (key: string) => key.split(NAV_KEY_SEPARATOR)[0]
export const MOUNT_CHUNK_EVENT = "mountchunk"
export const PREPARE_NEXT_EVENT = "prepare-next"
export const ENABLED_ROW =
  "[data-nav-key]:not(:disabled):not([aria-disabled=true]):not([data-disabled]):not([tabindex='-1'])"
