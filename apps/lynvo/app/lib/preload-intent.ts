import { getReducedVisualEffectsEnabled } from "./settings/reduced-visual-effects-preference"
import { whenIdle } from "./when-idle"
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
  timer = setTimeout(task, 200)
}
const queue: Array<() => void> = []
const advance = () => {
  const remaining = lastInput + 1000 - Date.now()
  if (remaining > 0) {
    setTimeout(() => whenIdle(advance), remaining)
    return
  }
  queue.shift()?.()
  if (queue.length) {
    whenIdle(advance)
  }
}
export const enqueuePreload = (task: () => void, first = false) => {
  if (!getReducedVisualEffectsEnabled()) {
    whenIdle(task)
    return
  }
  if (first) {
    queue.unshift(task)
  } else {
    queue.push(task)
  }
  if (queue.length === 1) {
    whenIdle(advance)
  }
}
