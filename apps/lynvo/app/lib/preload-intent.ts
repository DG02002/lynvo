import { getReducedVisualEffectsEnabled } from "./settings/reduced-visual-effects-preference"
import { whenIdle } from "./when-idle"
const PRELOAD_INTENT_DELAY_MS = 200
const IDLE_PRELOAD_PAUSE_MS = 1000
let timer: ReturnType<typeof setTimeout>
let lastInput = 0
const cancel = () => {
  lastInput = Date.now()
  clearTimeout(timer)
}
if (globalThis.window !== undefined) {
  for (const event of ["keydown", "pointerover", "focusin", "pointerdown"]) {
    window.addEventListener(event, cancel, true)
  }
  window.addEventListener(
    "pointermove",
    () => {
      lastInput = Date.now()
    },
    { passive: true }
  )
}
export const schedulePreload = (task: () => void) => {
  clearTimeout(timer)
  timer = setTimeout(task, PRELOAD_INTENT_DELAY_MS)
}
const queue: Array<() => void> = []
const advance = () => {
  const remaining = lastInput + IDLE_PRELOAD_PAUSE_MS - Date.now()
  if (remaining > 0) {
    setTimeout(() => whenIdle(advance), remaining)
    return
  }
  queue.shift()?.()
  if (queue.length) {
    whenIdle(advance)
  }
}
export const enqueuePreload = (task: () => void, prioritize = false) => {
  if (!getReducedVisualEffectsEnabled()) {
    whenIdle(task)
    return
  }
  if (prioritize) {
    queue.unshift(task)
  } else {
    queue.push(task)
  }
  if (queue.length === 1) {
    whenIdle(advance)
  }
}

export const createIntentPreloadHandlers = (task: () => void) => {
  const preload = () => schedulePreload(task)
  return { onPointerEnter: preload, onFocus: preload }
}
