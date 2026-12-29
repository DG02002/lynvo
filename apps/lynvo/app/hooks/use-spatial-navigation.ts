import { useEffect, useEffectEvent, useLayoutEffect } from "react"
import type { RefObject } from "react"
import { flushSync } from "react-dom"

import { getIsTvBroAndroidTv } from "~/lib/client-profile"
import { returnPlace, consumePlace, trackPlace } from "~/lib/last-place"
import { findNextIndex } from "~/lib/spatial-focus"
import type { Direction } from "~/lib/spatial-focus"

const DIRECTIONS = new Map<string, Direction>([
  ["PageUp", "up"],
  ["PageDown", "down"],
  ["ArrowUp", "up"],
  ["ArrowDown", "down"],
  ["ArrowLeft", "left"],
  ["ArrowRight", "right"],
])
const NAVIGABLE =
  "button:not(:disabled), a[href], [role=switch], [role=checkbox], [role=button][tabindex='0'], input[type=radio],input[type=checkbox]"
const SKIPPED = "[data-nav-skip]"
const OVERLAY =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'
const EDITABLE =
  "input:not([type=radio]):not([type=checkbox]), textarea, select, [contenteditable='true']"

declare global {
  interface Window {
    lynvoEarlyPress?: string
    lynvoEarlyFocus?: string
  }
}
const replay = (container: HTMLElement) => {
  const key = window.lynvoEarlyPress ?? window.lynvoEarlyFocus
  const press = Boolean(window.lynvoEarlyPress)
  delete window.lynvoEarlyPress
  delete window.lynvoEarlyFocus
  if (!key) {
    return false
  }
  const target = [
    ...container.querySelectorAll<HTMLElement>("[data-nav-key]"),
  ].find((element) => element.dataset.navKey === key)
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
  element.focus({ preventScroll: true })
  element.scrollIntoView({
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
const measuredTarget = (
  container: HTMLElement,
  current: Element,
  direction: Direction
) => {
  const candidates = [
    ...container.querySelectorAll<HTMLElement>(NAVIGABLE),
  ].flatMap((element) => {
    if (
      element === current ||
      element.closest(SKIPPED) ||
      element.matches(":disabled,[aria-disabled=true]")
    ) {
      return []
    }
    const box = measure(element)
    return box.width && box.height ? [{ element, box }] : []
  })
  return candidates[
    findNextIndex(
      candidates.map(({ box }) => box),
      measure(current),
      direction
    )
  ]?.element
}
const createIndex = (container: HTMLElement) => {
  let rows: Array<HTMLElement> = []
  const positions = new Map<Element, number>()
  let columns = 1
  const resize = () => {
    const chunk = container.querySelector("[data-nav-chunk]:not([aria-hidden])")
    const template = chunk && getComputedStyle(chunk).gridTemplateColumns
    columns = template && template !== "none" ? template.split(" ").length : 1
  }
  const update = () => {
    rows = [...container.querySelectorAll<HTMLElement>("[data-nav-key]")]
    positions.clear()
    rows.forEach((row, index) => positions.set(row, index))
  }
  update()
  resize()
  const changes = new MutationObserver((records) => {
    if (
      records.some(
        (record) =>
          record.type === "attributes" ||
          [...record.removedNodes, ...record.addedNodes].some(
            (node) =>
              node.nodeType === 1 &&
              ((node as Element).matches("[data-nav-key]") ||
                (node as Element).querySelector("[data-nav-key]"))
          )
      )
    ) {
      update()
    }
  })
  changes.observe(container, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-nav-key"],
  })
  let width = container.clientWidth
  const sizes = new ResizeObserver(() => {
    if (width !== container.clientWidth) {
      width = container.clientWidth
      resize()
    }
  })
  sizes.observe(container)
  return {
    disconnect: () => {
      changes.disconnect()
      sizes.disconnect()
    },
    target: (current: Element, direction: Direction, page: boolean) => {
      if (direction === "up" || direction === "down") {
        const chunk = current.closest("[data-nav-chunk]")
        const adjacent =
          direction === "up"
            ? chunk?.previousElementSibling
            : chunk?.nextElementSibling
        if (adjacent?.getAttribute("aria-hidden") === "true") {
          flushSync(() => {
            adjacent.dispatchEvent(new Event("mountchunk"))
          })
          update()
        }
      }
      const index = positions.get(current)
      if (index === undefined) {
        return undefined
      }
      if (direction === "left" || direction === "right") {
        const next = index + (direction === "left" ? -1 : 1)
        return Math.floor(index / columns) === Math.floor(next / columns)
          ? rows[next]
          : undefined
      }
      const jump = columns === 1 ? 5 : 2
      const step = page ? jump : 1
      const row = Math.floor(index / columns)
      const last = Math.floor((rows.length - 1) / columns)
      const next = Math.min(
        last,
        Math.max(0, row + (direction === "up" ? -step : step))
      )
      return next === row
        ? undefined
        : rows[Math.min(rows.length - 1, next * columns + (index % columns))]
    },
  }
}
const sideTarget = (
  container: HTMLElement,
  current: Element,
  direction: Direction
) => {
  if (direction === "left" && current.closest("[data-nav-region]")) {
    const sidebar = container.querySelector<HTMLElement>(
      "[data-nav-region=sidebar]"
    )
    if (
      sidebar &&
      !sidebar.contains(current) &&
      sidebar.getClientRects().length
    ) {
      return (
        sidebar.querySelector<HTMLElement>(
          "[aria-current], [aria-selected=true]"
        ) ?? sidebar.querySelector<HTMLElement>(NAVIGABLE)
      )
    }
    return container.querySelector<HTMLElement>("[data-nav-back]")
  }
  if (
    direction === "right" &&
    current.closest("[data-nav-back],[data-nav-region=sidebar]")
  ) {
    return container.querySelector<HTMLElement>("[data-nav-key]")
  }
  return undefined
}
const findByKey = (
  container: HTMLElement,
  key: string | undefined
): HTMLElement | undefined =>
  key === undefined
    ? undefined
    : ([...container.querySelectorAll<HTMLElement>("[data-nav-key]")].find(
        (element) => element.dataset.navKey === key
      ) ??
      (key.includes("\n")
        ? findByKey(container, key.split("\n")[0])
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
    if (container && currentViewKey === "library" && replay(container)) {
      return
    }
    if (!container || (!isUsingKeys && !getIsTvBroAndroidTv())) {
      return
    }
    const place = consumePlace(currentViewKey)
    if (place) {
      window.scrollTo(0, place.scroll)
      lastFocusedKeys.set(currentViewKey, place.focus)
    }
    const target =
      findByKey(container, getRememberedFocusKey(currentViewKey)) ??
      findByKey(container, place?.neighbor) ??
      findByKey(container, initialKey) ??
      container.querySelector<HTMLElement>(
        "[data-nav-key]:not(:disabled),[data-nav-back]"
      )
    if (target) {
      focusItem(target)
    } else if (currentViewKey === "settings") {
      const active = [
        ...container.querySelectorAll<HTMLElement>("[aria-current=page]"),
      ].find((element) => element.getClientRects().length)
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
    const model = createIndex(container)
    let frame = 0
    const moveFocus = (event: KeyboardEvent) => {
      const direction = DIRECTIONS.get(event.key)
      const current = document.activeElement
      if (
        !direction ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        !current ||
        !container.contains(current) ||
        current.matches(EDITABLE)
      ) {
        return
      }
      if (
        current.matches("input[type=radio]") &&
        (direction === "left" || direction === "right")
      ) {
        return
      }
      const page = event.key.startsWith("Page")
      const next =
        model.target(current, direction, page) ??
        sideTarget(container, current, direction) ??
        (page || (current.closest("[data-nav-chunk]") && direction !== "up")
          ? undefined
          : measuredTarget(container, current, direction))
      if (next) {
        event.preventDefault()
        if (frame && event.repeat) {
          return
        }
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(() => {
          frame = 0
        })
        focusItem(next)
      }
    }
    container.addEventListener("focusin", rememberFocus)
    container.addEventListener("keydown", moveFocus)
    return () => {
      stopTracking()
      model.disconnect()
      cancelAnimationFrame(frame)
      container.removeEventListener("focusin", rememberFocus)
      container.removeEventListener("keydown", moveFocus)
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

export const useDialogNavigation = () => {
  useEffect(() => {
    const move = (event: KeyboardEvent) => {
      const direction = DIRECTIONS.get(event.key)
      const current = document.activeElement
      const dialog = current?.closest<HTMLElement>(
        '[role="dialog"],[role="alertdialog"]'
      )
      if (
        !getIsTvBroAndroidTv() ||
        !current ||
        !dialog ||
        !direction ||
        event.defaultPrevented ||
        current.matches(EDITABLE) ||
        current.closest("[role=menu],[role=listbox]")
      ) {
        return
      }
      const next = measuredTarget(dialog, current, direction)
      if (next) {
        event.preventDefault()
        focusItem(next)
      }
    }
    document.addEventListener("keydown", move)
    return () => document.removeEventListener("keydown", move)
  }, [])
}
