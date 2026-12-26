import { useEffect, useRef, useState } from "react"
import type { RefObject } from "react"

interface AnimationActivity<ElementType extends HTMLElement> {
  animationContainerRef: RefObject<ElementType | null>
  isAnimationActive: boolean
}

export const useAnimationActivity = <
  ElementType extends HTMLElement,
>(): AnimationActivity<ElementType> => {
  const animationContainerRef = useRef<ElementType>(null)
  const [isInViewport, setIsInViewport] = useState(true)
  // Start visible on both server and client so hydration matches even when the
  // page loads in a background tab; the effect corrects it after mount.
  const [isPageVisible, setIsPageVisible] = useState(true)

  useEffect(() => {
    const updatePageVisibility = () =>
      setIsPageVisible(document.visibilityState === "visible")

    updatePageVisibility()
    document.addEventListener("visibilitychange", updatePageVisibility)

    const animationContainer = animationContainerRef.current
    if (!animationContainer || globalThis.IntersectionObserver === undefined) {
      return () =>
        document.removeEventListener("visibilitychange", updatePageVisibility)
    }

    const intersectionObserver = new IntersectionObserver(([entry]) =>
      setIsInViewport(entry.isIntersecting)
    )
    intersectionObserver.observe(animationContainer)

    return () => {
      intersectionObserver.disconnect()
      document.removeEventListener("visibilitychange", updatePageVisibility)
    }
  }, [])

  return {
    animationContainerRef,
    isAnimationActive: isInViewport && isPageVisible,
  }
}
