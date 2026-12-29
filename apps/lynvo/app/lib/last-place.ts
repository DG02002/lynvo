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
import { getIsTvBroAndroidTv } from "./client-profile"
import { getSessionUser } from "./session-store"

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
  if (!getIsTvBroAndroidTv()) {
    return undefined
  }
  const place = readStorageJson(key, schema)
  if (
    !place ||
    place.userId !== getSessionUser()?.userId ||
    place.address !== address() ||
    place.time > Date.now() ||
    Date.now() - place.time > 43_200_000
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
  if (!getSessionUser() || !getIsTvBroAndroidTv() || !active?.isConnected) {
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
  const parent = played.closest("[data-prefetch-row]")
  played = undefined
  const rows = [...document.querySelectorAll("[data-prefetch-row]")]
  if (parent) {
    rows[rows.indexOf(parent) + 1]?.dispatchEvent(new Event("prepare-next"))
  }
}
export const trackPlace = (element: HTMLElement, view: string) => {
  if (!getIsTvBroAndroidTv()) {
    return () => undefined
  }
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
    document.removeEventListener("visibilitychange", prepareNext)
    element.removeEventListener("focusin", remember)
    element.removeEventListener("click", remember, true)
    window.removeEventListener("pagehide", rememberPlace)
  }
}
