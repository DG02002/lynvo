import {
  struct,
  text,
  numeric,
  optional,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

import {
  readStorageJson,
  removeStorageItem,
  writeStorageItem,
} from "./browser-storage"
import { PREPARE_NEXT_EVENT } from "./navigation-keys"
import { getSessionUser } from "./session-store"
const LAST_PLACE_MAX_AGE_MS = 12 * 60 * 60 * 1000

const key = "lynvo-last-place:v1"
const address = () => location.pathname + location.search
const schema = struct({
  userId: text,
  address: text,
  time: numeric,
  view: text,
  focus: text,
  neighbor: optional(text),
  scroll: numeric,
  expanded: optional(text),
})
type Place = typeof schema.Type
const readPlace = (): Place | undefined => {
  const place = readStorageJson(key, schema)
  if (
    !place ||
    place.userId !== getSessionUser()?.userId ||
    place.address !== address() ||
    place.time > Date.now() ||
    Date.now() - place.time > LAST_PLACE_MAX_AGE_MS
  ) {
    return undefined
  }
  return place
}
let returning = readPlace()
export const returnPlace = (view: string) =>
  returning?.view === view ? returning : undefined
export const wasExpanded = (row: string) => returning?.expanded === row
export const consumePlace = (view: string) => {
  const place = returnPlace(view)
  if (place) {
    removeStorageItem(key)
    returning = undefined
  }
  return place
}
let active: HTMLElement | undefined
const rememberPlace = () => {
  if (!getSessionUser() || !active?.isConnected) {
    return
  }
  const container = active.closest<HTMLElement>("[data-place-view]")
  const view = container?.dataset.placeView
  const focus = active.dataset.navKey
  if (!container || !focus || !view) {
    return
  }
  const rows = [...container.querySelectorAll<HTMLElement>("[data-nav-key]")]
  const index = rows.indexOf(active)
  const neighbor = (rows[index + 1] ?? rows[index - 1])?.dataset.navKey
  const expanded = active.closest<HTMLElement>("[data-expanded-row]")?.dataset
    .expandedRow
  writeStorageItem(
    key,
    JSON.stringify({
      userId: getSessionUser()?.userId,
      address: address(),
      view,
      focus,
      neighbor,
      scroll: window.scrollY,
      expanded,
      time: Date.now(),
    })
  )
}
let played: HTMLElement | undefined
export const beforePlayback = () => {
  rememberPlace()
  played = active
}
const prepareNext = () => {
  if (document.visibilityState !== "visible" || !played) {
    return
  }
  const target = played
  played = undefined
  if (!target.isConnected) {
    return
  }
  const container = target.closest("[data-place-view]")
  const parent = target.closest("[data-prefetch-row]")
  if (!container || !parent) {
    return
  }
  const rows = [...container.querySelectorAll("[data-prefetch-row]")]
  const index = rows.indexOf(parent)
  if (index >= 0) {
    rows[index + 1]?.dispatchEvent(new Event(PREPARE_NEXT_EVENT))
  }
}
export const trackPlace = (element: HTMLElement, view: string) => {
  document.addEventListener("visibilitychange", prepareNext)
  element.dataset.placeView = view
  active =
    element.querySelector<HTMLElement>("[data-nav-key]:focus") ?? undefined
  const remember = (event: Event) => {
    const { target } = event
    if (target && "dataset" in target && "closest" in target) {
      const row = (target as HTMLElement).closest<HTMLElement>("[data-nav-key]")
      if (row && element.contains(row)) {
        active = row
      }
    }
  }
  element.addEventListener("focusin", remember)
  element.addEventListener("click", remember, true)
  window.addEventListener("pagehide", rememberPlace)
  return () => {
    if (played && element.contains(played)) {
      played = undefined
    }
    if (active && element.contains(active)) {
      active = undefined
    }
    document.removeEventListener("visibilitychange", prepareNext)
    element.removeEventListener("focusin", remember)
    element.removeEventListener("click", remember, true)
    window.removeEventListener("pagehide", rememberPlace)
  }
}
