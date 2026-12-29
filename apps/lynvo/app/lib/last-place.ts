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

const key = "lynvo-last-place:v1"
const address = () => location.pathname + location.search
const schema = struct({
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
export const rememberPlace = () => {
  if (!getIsTvBroAndroidTv() || !active?.isConnected) {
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
export const trackPlace = (element: HTMLElement, view: string) => {
  element.dataset.placeView = view
  const remember = (event: Event) => {
    const { target } = event
    if (target && "closest" in target && typeof target.closest === "function") {
      const row = [
        ...element.querySelectorAll<HTMLElement>("[data-nav-key]"),
      ].find((candidate) => candidate === target)
      if (row) {
        active = row
      }
    }
  }
  element.addEventListener("focusin", remember)
  element.addEventListener("click", remember, true)
  window.addEventListener("pagehide", rememberPlace)
  return () => {
    element.removeEventListener("focusin", remember)
    element.removeEventListener("click", remember, true)
    window.removeEventListener("pagehide", rememberPlace)
  }
}
