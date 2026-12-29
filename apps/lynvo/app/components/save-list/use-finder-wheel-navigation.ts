import { useEffect, useEffectEvent, useRef } from "react"
import type { RefObject } from "react"

import { getIsTvBroAndroidTv } from "~/lib/client-profile"
import { useReducedVisualEffects } from "~/lib/settings/reduced-visual-effects-preference"

import {
  getFinderWheelGestureUpdate,
  RESET_FINDER_WHEEL_GESTURE_STATE,
} from "./finder-wheel-gesture"
import type { FinderWheelGestureState } from "./finder-wheel-gesture"

interface UseFinderWheelNavigationOptions {
  contentRef: RefObject<HTMLDivElement | null>
  hasForwardFolderPaths: boolean
  navigateToParentFolder: () => void
  navigateToNextFolder: () => void
}

export const useFinderWheelNavigation = ({
  contentRef,
  hasForwardFolderPaths,
  navigateToParentFolder,
  navigateToNextFolder,
}: UseFinderWheelNavigationOptions) => {
  const gestureStateRef = useRef<FinderWheelGestureState>(
    RESET_FINDER_WHEEL_GESTURE_STATE
  )

  const resetHorizontalGesture = () => {
    gestureStateRef.current = RESET_FINDER_WHEEL_GESTURE_STATE
  }

  const handleContentWheel = useEffectEvent((event: WheelEvent) => {
    const gestureUpdate = getFinderWheelGestureUpdate({
      currentState: gestureStateRef.current,
      event,
      currentTimeMs: Date.now(),
      hasForwardFolderPaths,
    })
    gestureStateRef.current = gestureUpdate.nextState
    if (gestureUpdate.shouldPreventDefault) {
      event.preventDefault()
    }
    if (gestureUpdate.navigation === "parent-folder") {
      navigateToParentFolder()
    } else if (gestureUpdate.navigation === "next-folder") {
      navigateToNextFolder()
    }
  })

  const reduced = useReducedVisualEffects()
  useEffect(() => {
    const contentElement = contentRef.current
    if (reduced || getIsTvBroAndroidTv() || !contentElement) {
      return undefined
    }
    const handleNativeWheel = (event: WheelEvent) => {
      handleContentWheel(event)
    }
    contentElement.addEventListener("wheel", handleNativeWheel, {
      passive: false,
    })
    return () => contentElement.removeEventListener("wheel", handleNativeWheel)
  }, [contentRef, reduced])

  return { resetHorizontalGesture }
}
