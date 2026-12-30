export const NAV_KEY_SEPARATOR = "\n"
export const joinNavKey = (parent: string, child: string) =>
  parent + NAV_KEY_SEPARATOR + child
export const MOUNT_CHUNK_EVENT = "mountchunk"
const disabledClauses = [
  ":disabled",
  "[aria-disabled=true]",
  "[data-disabled]",
  "[tabindex='-1']",
]
export const DISABLED_SELECTOR = disabledClauses.join(",")
export const ENABLED_ROW =
  "[data-nav-key]" +
  disabledClauses.map((clause) => ":not(" + clause + ")").join("")
export const MENU_OVERLAY_SELECTOR = "[role=menu],[role=listbox]"
export const DIALOG_OVERLAY_SELECTOR = "[role=dialog],[role=alertdialog]"
