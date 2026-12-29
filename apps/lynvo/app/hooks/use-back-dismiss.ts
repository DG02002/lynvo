import { useBlocker } from "@tanstack/react-router"
import type { ShouldBlockFn } from "@tanstack/react-router"
import { useLayoutEffect, useEffect, useEffectEvent } from "react"

import { getIsTvBroAndroidTv } from "~/lib/client-profile"

interface Entry {
  priority: number
  dismiss: () => void
  accepts?: ShouldBlockFn
}
const stack = new Set<Entry>()
export const useBackDismiss = (
  open: boolean,
  dismiss: () => void,
  tier: number | ShouldBlockFn
) => {
  const accepts = typeof tier === "number" ? undefined : tier
  const priority = typeof tier === "number" ? tier : 0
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
const overlay = () =>
  getIsTvBroAndroidTv()
    ? document.querySelector<HTMLElement>(
        "[role=menu],[role=listbox],[role=dialog],[role=alertdialog]"
      )
    : null
const shouldBlock: ShouldBlockFn = (options) => {
  if (options.action !== "BACK" && options.action !== "GO") {
    return false
  }
  const top = topEntry()
  if (overlay()) {
    return true
  }
  return top?.accepts?.(options) ?? Boolean(top)
}
const dismissTop = () => {
  const top = topEntry()
  const popup = overlay()
  if (
    popup &&
    (!top ||
      top.priority < 30 ||
      document.activeElement?.closest("[role=menu],[role=listbox]"))
  ) {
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
