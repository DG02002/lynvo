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
})
type Place = typeof schema.Type
let returning: Place | null | undefined
const getReturning = (): Place | undefined => {
  if (returning === undefined) {
    returning = readStorageJson(key, schema) ?? null
  }
  const place = returning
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
export const returnPlace = (view: string) => {
  const place = getReturning()
  return place?.view === view ? place : undefined
}
export const consumePlace = (view: string) => {
  const place = returnPlace(view)
  if (place) {
    removeStorageItem(key)
    returning = null
  }
  return place
}
let active: HTMLElement | undefined
export const rememberPlace = () => {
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
  writeStorageItem(
    key,
    JSON.stringify({
      userId: getSessionUser()?.userId,
      address: address(),
      view,
      focus,
      neighbor,
      scroll: window.scrollY,
      time: Date.now(),
    })
  )
}
export const trackPlace = (element: HTMLElement, view: string) => {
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
    if (active && element.contains(active)) {
      active = undefined
    }
    element.removeEventListener("focusin", remember)
    element.removeEventListener("click", remember, true)
    window.removeEventListener("pagehide", rememberPlace)
  }
}
