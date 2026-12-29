import { useSyncExternalStore, useEffect, useState } from "react"
import type { ReactNode } from "react"

import {
  EXTRACTION_STATUS_MESSAGES,
  EXTRACTION_STATUS_ROTATION_INTERVAL_MS,
} from "~/lib/constants"
import { useReducedVisualEffects } from "~/lib/settings/reduced-visual-effects-preference"
import { cn } from "~/lib/utils"

import type { ExtractionStatusInput } from "./extraction-status-utils"
import { MEDIA_LIST_ROW_TITLE_CLASS } from "./media-list-row-constants"

interface ExtractionStatusTitleProps {
  readonly status: ExtractionStatusInput
  readonly fallbackLabel?: string
  readonly titleClassName?: string
  readonly children: ReactNode
}

type ExtractionStatusPhase = "idle" | "waiting"

interface UseExtractionStatusLifecycleOptions {
  readonly status: ExtractionStatusInput
  readonly fallbackLabel: string
  readonly shouldRotateMessages: boolean
}

interface ExtractionStatusLifecycle {
  readonly phase: ExtractionStatusPhase
  readonly message: string
  readonly shouldAnimateEntrance: boolean
}

interface ExtractionStatusTextProps {
  readonly message: string
  readonly titleClassName?: string
}

const DEFAULT_FALLBACK_LABEL = "Loading links…"
const PREFERS_REDUCED_MOTION_MEDIA_QUERY = "(prefers-reduced-motion: reduce)"

const motion = globalThis.window?.matchMedia?.(
  PREFERS_REDUCED_MOTION_MEDIA_QUERY
)
const listeners = new Set<() => void>()
motion?.addEventListener?.("change", () => {
  for (const listener of listeners) {
    listener()
  }
})
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const usePrefersReducedMotion = () => {
  const reduced = useReducedVisualEffects()
  const motionReduced = useSyncExternalStore(
    subscribe,
    () => motion?.matches ?? false,
    () => false
  )
  return reduced || motionReduced
}
const useExtractionStatusLifecycle = ({
  status,
  fallbackLabel,
  shouldRotateMessages,
}: UseExtractionStatusLifecycleOptions): ExtractionStatusLifecycle => {
  const isWaiting = status === "waiting"
  const [lifecycleState, setLifecycleState] = useState({
    observedStatus: status,
    messageIndex: 0,
    shouldAnimateEntrance: false,
  })
  const prefersReducedMotion = usePrefersReducedMotion()

  if (lifecycleState.observedStatus !== status) {
    setLifecycleState({
      observedStatus: status,
      messageIndex: 0,
      shouldAnimateEntrance:
        lifecycleState.observedStatus === "waiting" && status === "idle",
    })
  }

  useEffect(() => {
    if (!isWaiting || prefersReducedMotion) {
      return undefined
    }

    const intervalId = window.setInterval(() => {
      setLifecycleState((currentState) => ({
        ...currentState,
        messageIndex:
          (currentState.messageIndex + 1) %
          (EXTRACTION_STATUS_MESSAGES.length + 1),
      }))
    }, EXTRACTION_STATUS_ROTATION_INTERVAL_MS)

    return () => window.clearInterval(intervalId)
  }, [isWaiting, prefersReducedMotion])

  if (isWaiting) {
    if (
      !shouldRotateMessages ||
      prefersReducedMotion ||
      lifecycleState.messageIndex === 0
    ) {
      return {
        phase: "waiting",
        message: fallbackLabel,
        shouldAnimateEntrance: lifecycleState.shouldAnimateEntrance,
      }
    }
    return {
      phase: "waiting",
      message:
        EXTRACTION_STATUS_MESSAGES[lifecycleState.messageIndex - 1] ||
        fallbackLabel,
      shouldAnimateEntrance: lifecycleState.shouldAnimateEntrance,
    }
  }

  return {
    phase: "idle",
    message: "",
    shouldAnimateEntrance: lifecycleState.shouldAnimateEntrance,
  }
}

const ExtractionStatusText = ({
  message,
  titleClassName,
}: ExtractionStatusTextProps) => (
  <span
    className={cn(
      "flex min-w-0 items-center gap-1.5 text-muted-foreground",
      titleClassName ?? MEDIA_LIST_ROW_TITLE_CLASS
    )}
  >
    <span
      className={cn(
        "min-w-0 animate-in animation-duration-500 fade-in motion-reduce:animate-none"
      )}
    >
      <span className="shimmer shimmer-duration-2400">{message}</span>
    </span>
  </span>
)

const renderExtractionStatusChildren = (
  children: ReactNode,
  shouldAnimateEntrance: boolean
) => {
  if (shouldAnimateEntrance) {
    return (
      <div
        className={cn(
          "min-w-0 animate-in animation-duration-300 fill-mode-both fade-in slide-in-from-bottom-1 motion-reduce:animate-none"
        )}
      >
        {children}
      </div>
    )
  }
  return children
}

const ActiveExtractionTitle = ({
  status,
  fallbackLabel = DEFAULT_FALLBACK_LABEL,
  titleClassName,
  children,
}: ExtractionStatusTitleProps) => {
  const lifecycle = useExtractionStatusLifecycle({
    status,
    fallbackLabel,
    shouldRotateMessages: true,
  })

  if (lifecycle.phase === "idle") {
    return renderExtractionStatusChildren(
      children,
      lifecycle.shouldAnimateEntrance
    )
  }

  return (
    <ExtractionStatusText
      message={lifecycle.message}
      titleClassName={titleClassName}
    />
  )
}

export const ExtractionStatusTitle = (props: ExtractionStatusTitleProps) =>
  props.status === "idle" ? (
    props.children
  ) : (
    <ActiveExtractionTitle {...props} />
  )
