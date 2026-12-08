import { useEffect, useState, type RefObject } from "react"

import type { CSSVariableStyle } from "~/lib/style"

import {
  HOME_DEMO_CURSOR_TIP_OFFSET_X_PX,
  HOME_DEMO_CURSOR_TIP_OFFSET_Y_PX,
  REDUCED_MOTION_MEDIA_QUERY,
} from "./home-demo-constants"

export interface HomeDemoCursorPosition {
  left: number
  top: number
}

// The scripted cursor position travels through a custom property so the
// .home-demo-cursor class owns the transform declaration it transitions.
type HomeDemoCursorStyle = CSSVariableStyle<"--home-demo-cursor-transform">

const getHomeDemoCursorPosition = (
  stage: HTMLElement,
  target: HTMLElement
): HomeDemoCursorPosition => {
  const stageRect = stage.getBoundingClientRect()
  const targetRect = target.getBoundingClientRect()
  return {
    left:
      targetRect.left -
      stageRect.left +
      targetRect.width / 2 -
      HOME_DEMO_CURSOR_TIP_OFFSET_X_PX,
    top:
      targetRect.top -
      stageRect.top +
      targetRect.height / 2 -
      HOME_DEMO_CURSOR_TIP_OFFSET_Y_PX,
  }
}

/**
 * Tracks the element marked `data-demo-target={targetName}` inside the stage.
 * The position is re-measured on target change and on window resize.
 */
export const useHomeDemoCursorPosition = (
  stageRef: RefObject<HTMLElement | null>,
  targetName: string | null
) => {
  const [cursorPosition, setCursorPosition] =
    useState<HomeDemoCursorPosition | null>(null)

  useEffect(() => {
    const stage = stageRef.current
    const target =
      targetName === null
        ? null
        : stage?.querySelector<HTMLElement>(
            `[data-demo-target="${targetName}"]`
          )
    if (!stage || !target) {
      return undefined
    }

    const updateCursorPosition = () =>
      setCursorPosition(getHomeDemoCursorPosition(stage, target))

    updateCursorPosition()
    window.addEventListener("resize", updateCursorPosition)

    return () => window.removeEventListener("resize", updateCursorPosition)
  }, [stageRef, targetName])

  return cursorPosition
}

interface HomeDemoCursorProps {
  position: HomeDemoCursorPosition | null
  isVisible: boolean
  isPressed: boolean
}

export const HomeDemoCursor = ({
  position,
  isVisible,
  isPressed,
}: HomeDemoCursorProps) => {
  const cursorStyle: HomeDemoCursorStyle = {
    "--home-demo-cursor-transform": `translate3d(${position?.left ?? 0}px, ${position?.top ?? 0}px, 0)`,
  }

  return (
    // A pointer glyph renders white fill on a black outline, like an OS
    // cursor, regardless of theme.
    // oxlint-disable shadcn/no-raw-colors -- OS cursor glyph colors, not a theme color
    <svg
      className="home-demo-cursor pointer-events-none absolute z-[60] h-7 w-7 drop-shadow-cursor"
      data-visible={isVisible}
      data-pressed={isPressed}
      style={cursorStyle}
      viewBox="0 0 28 28"
      aria-hidden="true"
    >
      <path
        className="home-demo-cursor__shape"
        d="M5 3.5 22.1 17l-8.4 1.2-4.6 7.1L5 3.5Z"
        fill="white"
        stroke="black"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
    // oxlint-enable shadcn/no-raw-colors
  )
}

const useHomeDemoReducedMotion = () => {
  const [isReducedMotion, setIsReducedMotion] = useState(false)

  useEffect(() => {
    const reducedMotionQuery = window.matchMedia(REDUCED_MOTION_MEDIA_QUERY)
    const updateReducedMotion = () =>
      setIsReducedMotion(reducedMotionQuery.matches)

    updateReducedMotion()
    reducedMotionQuery.addEventListener("change", updateReducedMotion)

    return () =>
      reducedMotionQuery.removeEventListener("change", updateReducedMotion)
  }, [])

  return isReducedMotion
}

interface HomeDemoScriptOptions {
  // Index i is how long step i stays on screen. The script loops back to step
  // 0 after the last entry.
  readonly stepDurationsMs: readonly number[]
  // Shown instead of the timed script when reduced motion is requested. It
  // may be a step with no duration; the timer never runs for it.
  readonly reducedMotionStep: number
  readonly isAnimationActive: boolean
}

/**
 * Advances a scripted demo one step at a time. Timers stop while the demo is
 * off-screen or the page is hidden, and restart from the same step when it
 * becomes active again. Reduced motion pins the demo to reducedMotionStep.
 */
export const useHomeDemoScript = ({
  stepDurationsMs,
  reducedMotionStep,
  isAnimationActive,
}: HomeDemoScriptOptions) => {
  const [timedStep, setTimedStep] = useState(0)
  const isReducedMotion = useHomeDemoReducedMotion()

  useEffect(() => {
    if (isReducedMotion || !isAnimationActive) {
      return undefined
    }

    const delay = stepDurationsMs[timedStep]
    if (delay === undefined) {
      return undefined
    }

    const nextStep = timedStep >= stepDurationsMs.length - 1 ? 0 : timedStep + 1
    const timeout = window.setTimeout(() => setTimedStep(nextStep), delay)

    return () => window.clearTimeout(timeout)
  }, [isAnimationActive, isReducedMotion, timedStep, stepDurationsMs])

  return [
    isReducedMotion ? reducedMotionStep : timedStep,
    setTimedStep,
  ] as const
}
