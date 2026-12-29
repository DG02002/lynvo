import { text } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { useCallback, useEffect, useRef } from "react"

import { getIsTvBroAndroidTv } from "~/lib/client-profile"
import { savePaths } from "~/lib/paths"

interface SaveListLocationState {
  readonly lynvoSaveListScrollPosition?: number
  readonly lynvoSaveListReturnTo?: string
}

export const getSaveListScrollPosition = (
  state: unknown
): number | undefined => {
  if (
    !state ||
    typeof state !== "object" ||
    !("lynvoSaveListScrollPosition" in state)
  ) {
    return undefined
  }
  const scrollPosition = state.lynvoSaveListScrollPosition
  return typeof scrollPosition === "number" && Number.isFinite(scrollPosition)
    ? scrollPosition
    : undefined
}

export const createSaveListScrollLocationState = (
  scrollPosition: number
): SaveListLocationState => ({
  lynvoSaveListScrollPosition: scrollPosition,
})

export const getSaveListReturnTo = (state: unknown): string | undefined => {
  const decoded = text.decode(
    state && typeof state === "object" && "lynvoSaveListReturnTo" in state
      ? state.lynvoSaveListReturnTo
      : undefined
  )
  if (!decoded.ok) {
    return undefined
  }
  const returnTo = decoded.success
  return returnTo.startsWith(savePaths.root) ? returnTo : undefined
}

export const useSaveListFullscreen = (
  isFullscreen: boolean,
  restoredScrollPosition?: number
) => {
  const pageScrollPositionRef = useRef(restoredScrollPosition ?? 0)

  const prepareImmersiveNavigation = useCallback(() => {
    if (!isFullscreen) {
      pageScrollPositionRef.current = window.scrollY
      if (getIsTvBroAndroidTv()) {
        window.scrollTo(0, 0)
      }
    }
  }, [isFullscreen])
  const getRememberedScrollPosition = useCallback(
    () => pageScrollPositionRef.current,
    []
  )

  useEffect(() => {
    if (restoredScrollPosition !== undefined) {
      pageScrollPositionRef.current = restoredScrollPosition
    }
    if (!isFullscreen) {
      return undefined
    }
    if (getIsTvBroAndroidTv()) {
      return () => window.scrollTo(0, pageScrollPositionRef.current)
    }
    const previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    window.scrollTo(0, 0)

    return () => {
      document.body.style.overflow = previousBodyOverflow
      window.scrollTo(0, pageScrollPositionRef.current)
    }
  }, [isFullscreen, restoredScrollPosition])

  return { getRememberedScrollPosition, prepareImmersiveNavigation }
}
