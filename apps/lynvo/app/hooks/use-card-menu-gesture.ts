import { useCallback, useEffect, useRef, useState } from "react"
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  TouchEvent as ReactTouchEvent,
} from "react"

import { getIsTvBroAndroidTv } from "~/lib/client-profile"
import {
  CARD_MENU_LONG_PRESS_DURATION_MS,
  CARD_MENU_LONG_PRESS_MOVEMENT_TOLERANCE_PX,
} from "~/lib/constants"

interface MenuGesturePoint {
  readonly x: number
  readonly y: number
}

interface CardMenuGestureOptions {
  readonly enabled: boolean
  readonly onOpenMenu: (point: MenuGesturePoint | undefined) => void
}

interface CardMenuGestureHandlers {
  readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onTouchEnd: (event: ReactTouchEvent<HTMLElement>) => void
  readonly onContextMenu: (event: ReactMouseEvent<HTMLElement>) => void
}

interface CardMenuGestureControls {
  readonly menuGestureHandlers: CardMenuGestureHandlers
  readonly consumeLongPress: () => boolean
}

const useCardMenuGesture = ({
  enabled,
  onOpenMenu,
}: CardMenuGestureOptions): CardMenuGestureControls => {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pointerId = useRef<number | undefined>(undefined)
  const startPosition = useRef<{ x: number; y: number } | undefined>(undefined)
  const didLongPress = useRef(false)
  const longPressResetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  )
  const onOpenMenuRef = useRef(onOpenMenu)

  useEffect(() => {
    onOpenMenuRef.current = onOpenMenu
  }, [onOpenMenu])

  useEffect(
    () => () => {
      if (timer.current !== undefined) {
        clearTimeout(timer.current)
      }
      if (longPressResetTimer.current !== undefined) {
        clearTimeout(longPressResetTimer.current)
      }
    },
    []
  )

  const cancel = useCallback((event?: ReactPointerEvent<HTMLElement>) => {
    if (timer.current !== undefined) {
      clearTimeout(timer.current)
      timer.current = undefined
    }
    if (
      event &&
      pointerId.current !== undefined &&
      event.currentTarget.hasPointerCapture(pointerId.current)
    ) {
      event.currentTarget.releasePointerCapture(pointerId.current)
    }
    pointerId.current = undefined
    startPosition.current = undefined
  }, [])

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (
        getIsTvBroAndroidTv() ||
        !enabled ||
        (event.pointerType !== "touch" && event.pointerType !== "pen")
      ) {
        return
      }
      cancel()
      clearTimeout(longPressResetTimer.current)
      longPressResetTimer.current = undefined
      didLongPress.current = false
      pointerId.current = event.pointerId
      startPosition.current = { x: event.clientX, y: event.clientY }
      event.currentTarget.setPointerCapture(event.pointerId)
      const pressPoint = { x: event.clientX, y: event.clientY }
      timer.current = setTimeout(() => {
        timer.current = undefined
        didLongPress.current = true
        onOpenMenuRef.current(pressPoint)
      }, CARD_MENU_LONG_PRESS_DURATION_MS)
    },
    [cancel, enabled]
  )

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const start = startPosition.current
      if (!start || event.pointerId !== pointerId.current) {
        return
      }
      if (
        Math.hypot(event.clientX - start.x, event.clientY - start.y) >
        CARD_MENU_LONG_PRESS_MOVEMENT_TOLERANCE_PX
      ) {
        cancel(event)
      }
    },
    [cancel]
  )

  const onPointerEnd = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      cancel(event)
      if (didLongPress.current) {
        clearTimeout(longPressResetTimer.current)
        longPressResetTimer.current = setTimeout(() => {
          didLongPress.current = false
          longPressResetTimer.current = undefined
        }, 300)
      }
    },
    [cancel]
  )

  const onTouchEnd = useCallback((event: ReactTouchEvent<HTMLElement>) => {
    if (didLongPress.current) {
      event.preventDefault()
    }
  }, [])

  const onContextMenu = useCallback(
    (event: ReactMouseEvent<HTMLElement>) => {
      if (pointerId.current !== undefined || didLongPress.current) {
        event.preventDefault()
        return
      }
      if (!enabled) {
        return
      }
      event.preventDefault()
      onOpenMenuRef.current(
        event.clientX === 0 && event.clientY === 0
          ? undefined
          : { x: event.clientX, y: event.clientY }
      )
    },
    [enabled]
  )

  const consumeLongPress = useCallback((): boolean => {
    const shouldConsume = didLongPress.current
    didLongPress.current = false
    if (longPressResetTimer.current !== undefined) {
      clearTimeout(longPressResetTimer.current)
      longPressResetTimer.current = undefined
    }
    return shouldConsume
  }, [])

  return {
    menuGestureHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      onTouchEnd,
      onContextMenu,
    },
    consumeLongPress,
  }
}

interface MenuAnchor {
  readonly getBoundingClientRect: () => DOMRect
}

export interface MenuControls {
  readonly isOpen: boolean
  readonly setOpen: (open: boolean) => void
  readonly onOpenChangeComplete: (open: boolean) => void
  readonly anchor: MenuAnchor | undefined
}

export const getMenuRootProps = (menu: MenuControls | undefined) =>
  menu
    ? {
        open: menu.isOpen,
        onOpenChange: menu.setOpen,
        onOpenChangeComplete: menu.onOpenChangeComplete,
      }
    : { defaultOpen: true }

export const keepFocusOnTrigger = (trigger: HTMLElement | null): void => {
  if (document.activeElement === document.body) {
    trigger?.focus({ preventScroll: true })
  }
}

const OPEN_DIALOG = "[role=dialog][data-open],[role=alertdialog][data-open]"
export const getMenuPlacement = (menu: MenuControls | undefined) =>
  ({
    align: menu?.anchor ? "start" : "end",
    anchor: menu?.anchor,
    finalFocus: (closeType: string) =>
      closeType !== "touch" && !document.querySelector(OPEN_DIALOG),
  }) as const

interface CardMenuControls extends CardMenuGestureControls {
  readonly menu: MenuControls
}

export const useCardMenu = (enabled: boolean): CardMenuControls => {
  const [isOpen, setIsOpen] = useState(false)
  const [anchor, setAnchor] = useState<MenuAnchor>()
  const gesture = useCardMenuGesture({
    enabled,
    onOpenMenu: (point) => {
      setAnchor(
        point && {
          getBoundingClientRect: () => new DOMRect(point.x, point.y, 0, 0),
        }
      )
      setIsOpen(true)
    },
  })
  const setOpen = useCallback((open: boolean) => {
    if (open) {
      setAnchor(undefined)
    }
    setIsOpen(open)
  }, [])
  const onOpenChangeComplete = useCallback((open: boolean) => {
    if (!open) {
      setAnchor(undefined)
    }
  }, [])

  return { ...gesture, menu: { isOpen, setOpen, onOpenChangeComplete, anchor } }
}
