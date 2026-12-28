import { useEffect, useRef, useState } from "react"

const DONE_VISIBLE_MS = 1200

export const useDoneFeedback = (
  action: () => Promise<boolean>,
  onFeedbackEnd?: () => void
) => {
  const [status, setStatus] = useState<"idle" | "running" | "done">("idle")
  const isRunning = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const run = async (): Promise<void> => {
    if (isRunning.current) {
      return
    }
    isRunning.current = true
    clearTimeout(timer.current)
    setStatus("running")
    const didSucceed = await action()
    isRunning.current = false
    setStatus(didSucceed ? "done" : "idle")
    if (didSucceed) {
      timer.current = setTimeout(() => {
        if (onFeedbackEnd) {
          onFeedbackEnd()
        } else {
          setStatus("idle")
        }
      }, DONE_VISIBLE_MS)
    }
  }
  return { status, run }
}
