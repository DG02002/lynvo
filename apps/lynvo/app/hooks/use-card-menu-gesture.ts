import { useCallback, useEffect, useRef, useState } from "react"
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react"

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

  const onContextMenu = useCallback(
    (event: ReactMouseEvent<HTMLElement>) => {
      // A touch long press also fires contextmenu; the press timer owns that
      // gesture, so only the native menu is suppressed.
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
      onContextMenu,
    },
    consumeLongPress,
  }
}

interface MenuPointerAnchor {
  readonly left: number
  readonly top: number
}

interface CardMenuControls extends CardMenuGestureControls {
  readonly isMenuOpen: boolean
  readonly setMenuOpen: (open: boolean) => void
  readonly onMenuOpenChangeComplete: (open: boolean) => void
  readonly anchorBoxRef: React.RefObject<HTMLDivElement | null>
  /** Set while the menu was opened at a pointer; undefined keeps the corner. */
  readonly pointerAnchor: MenuPointerAnchor | undefined
}

/**
 * Owns a card menu opened by a touch long press or a right click. The menu
 * stays anchored to its hidden trigger, so a pointer open moves that trigger
 * to the pointer inside the anchor box; keyboard and click opens leave it in
 * the corner.
 */
export const useCardMenu = (enabled: boolean): CardMenuControls => {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [pointerAnchor, setPointerAnchor] = useState<
    MenuPointerAnchor | undefined
  >(undefined)
  const anchorBoxRef = useRef<HTMLDivElement>(null)
  const gesture = useCardMenuGesture({
    enabled,
    onOpenMenu: (point) => {
      const box = anchorBoxRef.current?.getBoundingClientRect()
      setPointerAnchor(
        point &&
          box && {
            left: Math.min(Math.max(point.x - box.left, 0), box.width),
            top: Math.min(Math.max(point.y - box.top, 0), box.height),
          }
      )
      setIsMenuOpen(true)
    },
  })
  const setMenuOpen = useCallback((open: boolean) => {
    if (open) {
      setPointerAnchor(undefined)
    }
    setIsMenuOpen(open)
  }, [])
  const onMenuOpenChangeComplete = useCallback((open: boolean) => {
    if (!open) {
      setPointerAnchor(undefined)
    }
  }, [])

  return {
    ...gesture,
    isMenuOpen,
    setMenuOpen,
    onMenuOpenChangeComplete,
    anchorBoxRef,
    pointerAnchor,
  }
}
