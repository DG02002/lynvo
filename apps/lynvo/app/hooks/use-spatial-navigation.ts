import { useEffect, useEffectEvent, useLayoutEffect } from "react"
import type { RefObject } from "react"

import { getIsTvBroAndroidTv } from "~/lib/client-profile"
import {
  returnPlace,
  consumePlace,
  trackPlace,
  prepareNextRow,
} from "~/lib/last-place"
import {
  getRootNavKey,
  ENABLED_ROW,
  DISABLED_SELECTOR,
  MENU_OVERLAY_SELECTOR,
  DIALOG_OVERLAY_SELECTOR,
} from "~/lib/navigation-keys"
import { findNextIndex } from "~/lib/spatial-focus"
import type { Direction } from "~/lib/spatial-focus"

import { createNavigationIndex } from "./navigation-index"

const DIRECTIONS = new Map<string, Direction>([
  ["PageUp", "up"],
  ["PageDown", "down"],
  ["ArrowUp", "up"],
  ["ArrowDown", "down"],
  ["ArrowLeft", "left"],
  ["ArrowRight", "right"],
])
const NAVIGABLE =
  "button:not(:disabled), a[href], [role=switch], [role=checkbox], [role=button], input[type=radio],input[type=checkbox]"
const READING_ROW =
  "[data-settings-row], [data-settings-meter], [data-usage-group]"
const SETTINGS_PANE = '[data-settings-panes] > [data-nav-region="list"]'
const isReadingTarget = (element: HTMLElement) =>
  element.hasAttribute("data-usage-group") ||
  (!element.closest('[role="status"], [data-usage-group]') &&
    !element.querySelector(NAVIGABLE + ",[data-settings-row]") &&
    !(
      element.hasAttribute("data-settings-meter") &&
      element.closest("[data-settings-row]")
    ))
const CLOSED_SELECT_TRIGGER =
  "[role=combobox][aria-haspopup=listbox][aria-expanded=false]"
const CLOSED_MENU_TRIGGER = "[aria-haspopup=menu][aria-expanded=false]"
const SKIPPED = "[data-nav-skip]"
const OVERLAY = [DIALOG_OVERLAY_SELECTOR, MENU_OVERLAY_SELECTOR].join(",")
const EDITABLE =
  "input:not([type=radio]):not([type=checkbox]), textarea, select, [contenteditable='true']"

declare global {
  interface Window {
    lynvoEarlyPress?: string
    lynvoEarlyFocus?: string
  }
}
const replayEarlyPreviewAction = (container: HTMLElement) => {
  const key = window.lynvoEarlyPress ?? window.lynvoEarlyFocus
  const press = Boolean(window.lynvoEarlyPress)
  delete window.lynvoEarlyPress
  delete window.lynvoEarlyFocus
  if (!key) {
    return false
  }
  const target = [...container.querySelectorAll<HTMLElement>(ENABLED_ROW)].find(
    (element) => element.dataset.navKey === key
  )
  if (!target) {
    return false
  }
  focusItem(target)
  if (press) {
    target.click()
  }
  return true
}
const lastFocusedKeys = new Map<string, string>()
let isUsingKeys = false

export const getRememberedFocusKey = (viewKey: string): string | undefined =>
  returnPlace(viewKey)?.focus ?? lastFocusedKeys.get(viewKey)

if (globalThis.window !== undefined) {
  window.addEventListener("keydown", () => (isUsingKeys = true), true)
  window.addEventListener("pointerdown", () => (isUsingKeys = false), true)
}

const focusItem = (element: HTMLElement): void => {
  if (element.matches(READING_ROW)) {
    element.tabIndex = -1
  }
  element.focus({ preventScroll: true })
  const row = getIsTvBroAndroidTv()
    ? element.closest<HTMLElement>("[data-settings-row]")
    : null
  if (row && element.matches('input[name="media-view"]')) {
    const pane = row.closest("[data-nav-region=list]")
    if (pane && pane.clientHeight >= row.clientHeight) {
      pane.scrollTop = pane.scrollHeight
      return
    }
  }
  const target = row ?? element
  target.scrollIntoView({
    behavior: "instant",
    block: "nearest",
    inline: "nearest",
  })
}

const measure = (element: Element) =>
  (element.matches("input[type=radio]")
    ? (element.closest("label") ?? element)
    : element
  ).getBoundingClientRect()
const candidatesIn = (container: HTMLElement, current: Element) => {
  const settings = container.matches(SETTINGS_PANE) && getIsTvBroAndroidTv()
  let selector = NAVIGABLE
  if (container.matches(DIALOG_OVERLAY_SELECTOR)) {
    selector += ",input,textarea"
  } else if (settings) {
    selector += "," + READING_ROW
  }
  return [...container.querySelectorAll<HTMLElement>(selector)].flatMap(
    (element) => {
      if (
        element === current ||
        element.closest(SKIPPED) ||
        (settings && element.matches(READING_ROW)
          ? !isReadingTarget(element)
          : element.matches(DISABLED_SELECTOR))
      ) {
        return []
      }
      const box = measure(element)
      return box.width && box.height ? [{ element, box }] : []
    }
  )
}
const measuredTarget = (
  container: HTMLElement,
  current: Element,
  direction: Direction
) => {
  const candidates = candidatesIn(container, current)
  return candidates[
    findNextIndex(
      candidates.map(({ box }) => box),
      measure(current),
      direction
    )
  ]?.element
}
interface MoveOptions {
  container: HTMLElement
  current: Element
  direction: Direction
  viewKey: string
  page: boolean
  navigationIndex: ReturnType<typeof createNavigationIndex>
}
const nearestY = (region: HTMLElement, current: Element) => {
  const origin = measure(current)
  let distance = Infinity
  let nearest: HTMLElement | undefined
  for (const candidate of candidatesIn(region, current)) {
    const difference = Math.abs(
      candidate.box.top + candidate.box.bottom - origin.top - origin.bottom
    )
    if (difference < distance) {
      distance = difference
      nearest = candidate.element
    }
  }
  return nearest
}
const sideTarget = ({
  container,
  current,
  direction,
  viewKey,
}: MoveOptions) => {
  const sidebar = container.querySelector<HTMLElement>(
    "[data-nav-region=sidebar]"
  )
  const list = container.querySelector<HTMLElement>("[data-nav-region=list]")
  if (direction === "left" && current.closest("[data-nav-region]")) {
    if (
      sidebar &&
      !sidebar.contains(current) &&
      sidebar.getClientRects().length
    ) {
      const selected = sidebar.querySelector<HTMLElement>(
        "[aria-current=page],[aria-selected=true]"
      )
      if (
        selected &&
        !selected.matches(DISABLED_SELECTOR) &&
        measure(selected).height
      ) {
        return selected
      }
      const nearest = nearestY(sidebar, current)
      if (nearest) {
        return nearest
      }
    }
    return container.querySelector<HTMLElement>("[data-nav-back]")
  }
  if (
    direction === "right" &&
    list &&
    current.closest("[data-nav-back],[data-nav-region=sidebar]")
  ) {
    return (
      (viewKey === "settings" && getIsTvBroAndroidTv()
        ? candidatesIn(list, current)[0]?.element
        : undefined) ??
      findByKey(list, getRememberedFocusKey(viewKey)) ??
      nearestY(list, current) ??
      list.querySelector<HTMLElement>(ENABLED_ROW)
    )
  }
  return undefined
}
const TAB_SCOPE = "[data-folder-tabs] nav,[data-immersive-header]"
const OPEN_TAB = "[data-folder-tabs] [aria-current=page]"
const preferOpenTab = (
  current: Element,
  direction: Direction,
  target: HTMLElement | undefined
) => {
  const scope = target?.closest(TAB_SCOPE)
  if (
    !scope ||
    scope.contains(current) ||
    direction === "left" ||
    direction === "right"
  ) {
    return target
  }
  return (
    [...scope.querySelectorAll<HTMLElement>(OPEN_TAB)].find(
      (tab) => tab.getClientRects().length
    ) ?? target
  )
}
const openSettingsSelect = (current: Element, event: KeyboardEvent) => {
  if (event.key !== "ArrowRight" || !current.matches(CLOSED_SELECT_TRIGGER)) {
    return false
  }
  event.preventDefault()
  event.stopPropagation()
  if (!event.repeat) {
    current.closest<HTMLButtonElement>("button")?.click()
  }
  return true
}

const activeSettingsTab = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>("[aria-current=page]")].find(
    (tab) => tab.getClientRects().length
  )

const resolveTarget = (options: MoveOptions) => {
  const { current, direction } = options
  if (
    options.viewKey === "settings" &&
    getIsTvBroAndroidTv() &&
    (direction === "up" || direction === "down")
  ) {
    const region = current.closest<HTMLElement>("[data-nav-region]")
    if (region) {
      const origin = measure(current)
      const candidates = candidatesIn(region, current)
      const next =
        direction === "down"
          ? candidates.find(({ box }) => box.top >= origin.bottom - 2)
          : candidates.findLast(({ box }) => box.bottom <= origin.top + 2)
      if (next?.element.matches('input[name="media-view"]')) {
        return measuredTarget(region, current, direction)
      }
      return next?.element
    }
  }
  return resolveListTarget(options)
}
const resolveListTarget = (options: MoveOptions) => {
  const { navigationIndex, current, direction, page, container } = options
  const rowTarget =
    (direction === "up" || direction === "down") &&
    current.matches(CLOSED_MENU_TRIGGER)
      ? current
          .closest("[data-row-state]")
          ?.querySelector<HTMLElement>(ENABLED_ROW)
      : undefined
  const indexed = navigationIndex.target(rowTarget ?? current, direction, page)
  if (page || indexed) {
    return indexed
  }
  if (direction === "left" || direction === "right") {
    const region = current.closest<HTMLElement>("[data-nav-region]")
    const scope =
      current.closest<HTMLElement>("[data-row-state],header") ??
      region ??
      container
    if (
      !region &&
      current.matches("[data-nav-key]") &&
      container.hasAttribute("data-nav-grid")
    ) {
      return undefined
    }
    return measuredTarget(scope, current, direction) ?? sideTarget(options)
  }
  if (
    direction === "down" &&
    current.closest("[data-immersive-header]") &&
    current.matches(CLOSED_MENU_TRIGGER)
  ) {
    const subfolders = container.querySelector<HTMLElement>(
      "[data-subfolder-tabs]"
    )
    return (
      (subfolders && candidatesIn(subfolders, current)[0]?.element) ??
      container.querySelector<HTMLElement>(
        "[data-nav-region=list] " + ENABLED_ROW
      ) ??
      measuredTarget(container, current, direction)
    )
  }
  const list = current.closest<HTMLElement>("[data-nav-region=list]")
  if (
    (rowTarget || current.matches("[data-nav-key]")) &&
    (list || container.hasAttribute("data-nav-grid"))
  ) {
    return direction === "up"
      ? measuredTarget(container, current, direction)
      : undefined
  }
  if (!list) {
    return measuredTarget(container, current, direction)
  }
  return (
    measuredTarget(list, current, direction) ??
    (direction === "up"
      ? measuredTarget(container, current, direction)
      : undefined)
  )
}
const findByKey = (
  container: HTMLElement,
  key: string | undefined
): HTMLElement | undefined =>
  key === undefined
    ? undefined
    : ([...container.querySelectorAll<HTMLElement>(ENABLED_ROW)].find(
        (element) => element.dataset.navKey === key
      ) ??
      (getRootNavKey(key) !== key
        ? findByKey(container, getRootNavKey(key))
        : undefined))

interface SpatialNavigationOptions {
  readonly containerRef: RefObject<HTMLElement | null>
  readonly viewKey: string
  readonly initialKey?: string
  readonly isReady?: boolean
}

const isElement = (target: EventTarget | null): target is Element =>
  target !== null && "closest" in target

export const useSpatialNavigation = ({
  containerRef,
  viewKey,
  initialKey,
  isReady = true,
}: SpatialNavigationOptions): void => {
  const restoreFocus = useEffectEvent((currentViewKey: string) => {
    const container = containerRef.current
    if (
      container &&
      currentViewKey === "library" &&
      replayEarlyPreviewAction(container)
    ) {
      return
    }
    if (!container || document.activeElement?.closest("[data-folder-tabs]")) {
      return
    }
    const place = consumePlace(currentViewKey)
    if (!place && !isUsingKeys && !getIsTvBroAndroidTv()) {
      return
    }
    if (place) {
      window.scrollTo(0, place.scroll)
      lastFocusedKeys.set(currentViewKey, place.focus)
    }
    const target =
      findByKey(container, getRememberedFocusKey(currentViewKey)) ??
      findByKey(container, place?.neighbor) ??
      findByKey(container, initialKey) ??
      container.querySelector<HTMLElement>(ENABLED_ROW + ",[data-nav-back]")
    if (target) {
      focusItem(target)
      if (
        place?.played &&
        (target.dataset.navKey === place.focus ||
          target.dataset.navKey === getRootNavKey(place.focus))
      ) {
        prepareNextRow(container, target)
      }
    } else if (currentViewKey === "settings") {
      const active = activeSettingsTab(container)
      if (active) {
        focusItem(active)
      }
    }
  })

  useLayoutEffect(() => {
    if (isReady) {
      restoreFocus(viewKey)
    }
  }, [isReady, viewKey])

  useEffect(() => {
    const container = containerRef.current
    if (!container || !isReady) {
      return undefined
    }
    const rememberFocus = (event: FocusEvent) => {
      const key = isElement(event.target)
        ? event.target.closest<HTMLElement>("[data-nav-key]")?.dataset.navKey
        : undefined
      if (key !== undefined) {
        lastFocusedKeys.set(viewKey, key)
      }
    }
    const stopTracking = trackPlace(container, viewKey)
    const navigationIndex = createNavigationIndex(container)
    let frame = 0
    const actions =
      viewKey === "library" || viewKey === "settings"
        ? document.querySelector<HTMLElement>("[data-tv-actions]")
        : null
    const returnTarget = () => {
      if (viewKey === "settings") {
        return activeSettingsTab(container)
      }
      return (
        findByKey(container, getRememberedFocusKey(viewKey)) ??
        container.querySelector<HTMLElement>(ENABLED_ROW)
      )
    }
    const moveFromActions = (event: KeyboardEvent) => {
      const current = document.activeElement
      const direction = DIRECTIONS.get(event.key)
      if (
        !actions ||
        !current ||
        !actions.contains(current) ||
        !direction ||
        event.defaultPrevented
      ) {
        return
      }
      event.preventDefault()
      const next =
        direction === "down"
          ? returnTarget()
          : measuredTarget(actions, current, direction)
      if (next) {
        focusItem(next)
      }
    }
    actions?.addEventListener("keydown", moveFromActions)
    const captureSettingsKeys = viewKey === "settings" && getIsTvBroAndroidTv()
    const navigationKey = (event: KeyboardEvent) => {
      const direction = DIRECTIONS.get(event.key)
      const current = document.activeElement
      if (
        captureSettingsKeys &&
        event.key === "Enter" &&
        current?.matches('input[name="media-view"]') &&
        !event.defaultPrevented &&
        container.contains(current)
      ) {
        event.preventDefault()
        if (!event.repeat) {
          const input = current as HTMLInputElement
          input.click()
        }
        return undefined
      }
      if (
        !direction ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        !current ||
        !container.contains(current) ||
        (captureSettingsKeys &&
          (current.closest(OVERLAY) ||
            current.matches("[aria-haspopup][aria-expanded=true]") ||
            openSettingsSelect(current, event))) ||
        current.matches(EDITABLE)
      ) {
        return undefined
      }
      const mediaView =
        captureSettingsKeys && current.matches('input[name="media-view"]')
      if (mediaView) {
        event.preventDefault()
      }
      if (
        !mediaView &&
        current.matches("input[type=radio]") &&
        (direction === "left" || direction === "right")
      ) {
        return undefined
      }
      return { current, direction }
    }
    const scrollUsage = (
      settingsPane: Element | null,
      { current, direction }: Pick<MoveOptions, "current" | "direction">,
      event: KeyboardEvent
    ) => {
      if (
        settingsPane &&
        current.hasAttribute("data-usage-group") &&
        (direction === "up" || direction === "down")
      ) {
        const group = measure(current)
        const pane = measure(settingsPane)
        const remaining =
          direction === "down"
            ? group.bottom - pane.bottom
            : pane.top - group.top
        if (remaining > 1 && group.height > pane.height) {
          event.preventDefault()
          settingsPane.scrollBy(
            0,
            Math.min(remaining, pane.height * 0.8) *
              (direction === "down" ? 1 : -1)
          )
          return true
        }
      }
      return false
    }
    const focusNext = (
      next: HTMLElement,
      direction: Direction,
      event: KeyboardEvent
    ) => {
      event.preventDefault()
      if (frame && event.repeat) {
        return
      }
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        frame = 0
      })
      if (
        direction === "up" &&
        viewKey === "library" &&
        getIsTvBroAndroidTv() &&
        navigationIndex.isFirstRow(next) &&
        next.closest("[data-nav-grid]")
      ) {
        next.focus({ preventScroll: true })
        window.scrollTo({ top: 0, behavior: "instant" })
      } else {
        focusItem(next)
      }
    }

    const moveFocus = (event: KeyboardEvent) => {
      const key = navigationKey(event)
      if (!key) {
        return
      }
      const { current, direction } = key
      const page = event.key.startsWith("Page")
      const settingsPane = captureSettingsKeys
        ? current.closest(SETTINGS_PANE)
        : null
      if (scrollUsage(settingsPane, key, event)) {
        return
      }
      const next =
        preferOpenTab(
          current,
          direction,
          resolveTarget({
            container,
            current,
            direction,
            page,
            viewKey,
            navigationIndex,
          }) ?? undefined
        ) ??
        (direction === "up" && !settingsPane
          ? actions?.querySelector<HTMLElement>("button, a")
          : undefined)
      if (
        (captureSettingsKeys &&
          event.key.startsWith("Arrow") &&
          current.matches(CLOSED_SELECT_TRIGGER + "," + CLOSED_MENU_TRIGGER)) ||
        (current.matches(CLOSED_MENU_TRIGGER) &&
          (next ||
            (event.key.startsWith("Arrow") &&
              current.closest("[data-row-state],[data-immersive-header]"))))
      ) {
        event.preventDefault()
        event.stopPropagation()
      }
      if (
        settingsPane &&
        !next &&
        (direction === "up" || direction === "down")
      ) {
        event.preventDefault()
        settingsPane.scrollTop =
          direction === "up" ? 0 : settingsPane.scrollHeight
        return
      }
      if (next) {
        focusNext(next, direction, event)
      }
    }
    container.addEventListener("focusin", rememberFocus)
    container.addEventListener("keydown", moveFocus, captureSettingsKeys)
    return () => {
      actions?.removeEventListener("keydown", moveFromActions)
      stopTracking()
      navigationIndex.disconnect()
      cancelAnimationFrame(frame)
      container.removeEventListener("focusin", rememberFocus)
      container.removeEventListener("keydown", moveFocus, captureSettingsKeys)
    }
  }, [containerRef, isReady, viewKey])
}

export const useBackKey = (onBack: () => void, enabled = true): void => {
  const goBack = useEffectEvent((event: KeyboardEvent) => {
    if (
      !enabled ||
      (event.key !== "Escape" && event.key !== "Backspace") ||
      event.defaultPrevented ||
      (isElement(event.target) &&
        (event.target.matches(EDITABLE) || event.target.closest(OVERLAY)))
    ) {
      return
    }
    event.preventDefault()
    onBack()
  })

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => goBack(event)
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])
}

const dialogTarget = (
  dialog: HTMLElement,
  current: Element,
  direction: Direction
) => {
  if (
    dialog.hasAttribute("data-remote-play-dialog") &&
    (direction === "up" || direction === "down")
  ) {
    const buttons = candidatesIn(dialog, dialog).map(({ element }) => element)
    const index = buttons.indexOf(
      current.closest<HTMLElement>("button") ?? dialog
    )
    return buttons[index + (direction === "down" ? 1 : -1)]
  }
  if (current === dialog) {
    return candidatesIn(dialog, current)[0]?.element
  }
  return measuredTarget(dialog, current, direction)
}

export const useDialogNavigation = () => {
  useEffect(() => {
    const move = (event: KeyboardEvent) => {
      const direction = DIRECTIONS.get(event.key)
      const current = document.activeElement
      const dialog = current?.closest<HTMLElement>(DIALOG_OVERLAY_SELECTOR)
      if (
        !getIsTvBroAndroidTv() ||
        !current ||
        !dialog ||
        !direction ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        current.closest(MENU_OVERLAY_SELECTOR) ||
        current.matches("[aria-haspopup][aria-expanded=true]") ||
        (current.matches(EDITABLE) &&
          !(
            current.matches(
              "input:is([type=text],[type=search],[type=url],[type=password],[type=email],:not([type]))"
            ) &&
            (direction === "up" || direction === "down")
          ))
      ) {
        return
      }
      const next = dialogTarget(dialog, current, direction)
      if (
        next ||
        current.matches(CLOSED_SELECT_TRIGGER + "," + CLOSED_MENU_TRIGGER)
      ) {
        event.preventDefault()
        event.stopPropagation()
      }
      if (next) {
        focusItem(next)
      }
    }
    document.addEventListener("keydown", move, true)
    return () => document.removeEventListener("keydown", move, true)
  }, [])
}
