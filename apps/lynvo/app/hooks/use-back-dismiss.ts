import { useBlocker } from "@tanstack/react-router"
import type { ShouldBlockFn } from "@tanstack/react-router"
import { useLayoutEffect, useEffect, useEffectEvent } from "react"

import { getIsTvBroAndroidTv } from "~/lib/client-profile"
import {
  MENU_OVERLAY_SELECTOR,
  DIALOG_OVERLAY_SELECTOR,
} from "~/lib/navigation-keys"

export const BACK_DISMISS_PRIORITY = {
  subfolder: 0,
  expandedRow: 10,
  selection: 20,
  dialog: 30,
} as const
export type BackDismissPriority =
  (typeof BACK_DISMISS_PRIORITY)[keyof typeof BACK_DISMISS_PRIORITY]
interface Entry {
  priority: BackDismissPriority
  dismiss: () => void
  accepts?: ShouldBlockFn
}
const stack = new Set<Entry>()
export const useBackDismiss = (
  open: boolean,
  dismiss: () => void,
  priorityOrPredicate: BackDismissPriority | ShouldBlockFn
) => {
  const accepts =
    typeof priorityOrPredicate === "number" ? undefined : priorityOrPredicate
  const priority =
    typeof priorityOrPredicate === "number"
      ? priorityOrPredicate
      : BACK_DISMISS_PRIORITY.subfolder
  const run = useEffectEvent(dismiss)
  useLayoutEffect(() => {
    if (!open || (!accepts && !getIsTvBroAndroidTv())) {
      return undefined
    }
    const entry = { priority, dismiss: () => run(), accepts }
    stack.add(entry)
    return () => {
      stack.delete(entry)
    }
  }, [open, priority, accepts])
}

const topEntry = () =>
  [...stack].toSorted((left, right) => left.priority - right.priority).at(-1)
const activeOverlay = (selector: string) => {
  if (!getIsTvBroAndroidTv()) {
    return null
  }
  return (
    document.activeElement?.closest<HTMLElement>(selector) ??
    [...document.querySelectorAll<HTMLElement>(selector)].at(-1)
  )
}
const activeMenu = () => activeOverlay(MENU_OVERLAY_SELECTOR)
const activeDialog = () => activeOverlay(DIALOG_OVERLAY_SELECTOR)
const shouldBlock: ShouldBlockFn = (options) => {
  if (options.action !== "BACK" && options.action !== "GO") {
    return false
  }
  if (activeMenu() || activeDialog()) {
    return true
  }
  const top = topEntry()
  return top?.accepts?.(options) ?? Boolean(top)
}
const escapeOverlay = (popup: HTMLElement) => {
  const target = popup.contains(document.activeElement)
    ? document.activeElement
    : popup
  target?.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    })
  )
}
const dismissTop = () => {
  const menu = activeMenu()
  if (menu) {
    escapeOverlay(menu)
    return
  }
  const top = topEntry()
  if (top && top.priority >= BACK_DISMISS_PRIORITY.dialog) {
    top.dismiss()
    return
  }
  const dialog = activeDialog()
  if (dialog) {
    escapeOverlay(dialog)
    return
  }
  top?.dismiss()
}
export const useBackDismissBlocker = () => {
  const blocker = useBlocker({
    shouldBlockFn: shouldBlock,
    enableBeforeUnload: false,
    withResolver: true,
  })
  const handle = useEffectEvent(() => {
    if (blocker.status === "blocked") {
      blocker.reset()
      dismissTop()
    }
  })
  useEffect(() => {
    let active = true
    if (blocker.status === "blocked") {
      queueMicrotask(() => {
        if (active) {
          handle()
        }
      })
    }
    return () => {
      active = false
    }
  }, [blocker.status])
}
