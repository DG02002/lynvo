import { useEffect, useEffectEvent, useLayoutEffect } from "react"
import type { RefObject } from "react"

import { getIsTvBroAndroidTv } from "~/lib/client-profile"
import { findNextIndex } from "~/lib/spatial-focus"
import type { Direction } from "~/lib/spatial-focus"

const DIRECTIONS = new Map<string, Direction>([
  ["ArrowUp", "up"],
  ["ArrowDown", "down"],
  ["ArrowLeft", "left"],
  ["ArrowRight", "right"],
])
const NAVIGABLE = "button:not(:disabled), a[href]"
const SKIPPED = "[data-nav-skip]"
const OVERLAY =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'
const EDITABLE = "input, textarea, select, [contenteditable='true']"

const lastFocusedKeys = new Map<string, string>()
let isUsingKeys = false

if (globalThis.window !== undefined) {
  window.addEventListener("keydown", () => (isUsingKeys = true), true)
  window.addEventListener("pointerdown", () => (isUsingKeys = false), true)
}

const focusItem = (element: HTMLElement): void => {
  element.focus({ preventScroll: true })
  element.scrollIntoView({ block: "nearest", inline: "nearest" })
}

const getNavigableItems = (container: HTMLElement): Array<HTMLElement> =>
  [...container.querySelectorAll<HTMLElement>(NAVIGABLE)].filter(
    (element) => !element.closest(SKIPPED) && element.offsetParent !== null
  )

const findByKey = (
  container: HTMLElement,
  key: string | undefined
): HTMLElement | undefined =>
  key === undefined
    ? undefined
    : [...container.querySelectorAll<HTMLElement>("[data-nav-key]")].find(
        (element) => element.dataset.navKey === key
      )

export const openNavItem = (
  container: HTMLElement | null,
  key: string
): void => {
  const target = container ? findByKey(container, key) : undefined
  if (target) {
    focusItem(target)
    target.click()
  }
}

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
    if (!container || (!isUsingKeys && !getIsTvBroAndroidTv())) {
      return
    }
    const target =
      findByKey(container, lastFocusedKeys.get(currentViewKey)) ??
      findByKey(container, initialKey) ??
      container.querySelector<HTMLElement>("[data-nav-key]")
    if (target) {
      focusItem(target)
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
      const items = getNavigableItems(container).filter(
        (element) => element !== current
      )
      const next =
        items[
          findNextIndex(
            items.map((element) => element.getBoundingClientRect()),
            current.getBoundingClientRect(),
            direction
          )
        ]
      if (next) {
        event.preventDefault()
        focusItem(next)
      }
    }
    container.addEventListener("focusin", rememberFocus)
    container.addEventListener("keydown", moveFocus)
    return () => {
      container.removeEventListener("focusin", rememberFocus)
      container.removeEventListener("keydown", moveFocus)
    }
  }, [containerRef, isReady, viewKey])
}

export const useBackKey = (onBack: () => void): void => {
  const goBack = useEffectEvent((event: KeyboardEvent) => {
    if (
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
