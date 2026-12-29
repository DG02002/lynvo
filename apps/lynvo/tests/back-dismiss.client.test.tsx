import { act } from "react"
import { createRoot } from "react-dom/client"
import { expect, it, vi, afterEach } from "vitest"

import type { BackDismissPriority } from "~/hooks/use-back-dismiss"
import {
  BACK_DISMISS_PRIORITY,
  useBackDismiss,
  useBackDismissBlocker,
} from "~/hooks/use-back-dismiss"
const historyState = vi.hoisted(() => ({
  blocked: false,
  shouldBlock: (_options: { action: string }) => false,
}))
vi.mock("@tanstack/react-router", () => ({
  useBlocker: ({
    shouldBlockFn,
  }: {
    shouldBlockFn: typeof historyState.shouldBlock
  }) => {
    historyState.shouldBlock = shouldBlockFn
    return {
      status: historyState.blocked ? "blocked" : "idle",
      reset: () => {
        historyState.blocked = false
      },
    }
  },
}))
const dismissed: Array<number> = []
const Surface = ({ level }: { level: BackDismissPriority }) => {
  useBackDismiss(
    true,
    () => {
      dismissed.push(level)
    },
    level
  )
  return null
}
const Layout = ({ levels }: { levels: ReadonlyArray<BackDismissPriority> }) => {
  useBackDismissBlocker()
  return levels.map((level) => <Surface key={level} level={level} />)
}
afterEach(() => {
  historyState.blocked = false
  vi.unstubAllGlobals()
})
it("handles only history exits and dismisses one layer at a time", async () => {
  vi.stubGlobal("TVBro", {})
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const root = createRoot(document.createElement("div"))
  const levels = [
    BACK_DISMISS_PRIORITY.subfolder,
    BACK_DISMISS_PRIORITY.expandedRow,
    BACK_DISMISS_PRIORITY.selection,
    BACK_DISMISS_PRIORITY.dialog,
  ]
  const render = () => act(async () => root.render(<Layout levels={levels} />))
  const back = async () => {
    historyState.blocked = historyState.shouldBlock({ action: "BACK" })
    await render()
    levels.pop()
    await render()
  }
  await render()
  expect(historyState.shouldBlock({ action: "PUSH" })).toBe(false)
  expect(historyState.shouldBlock({ action: "REPLACE" })).toBe(false)
  await back()
  await back()
  await back()
  await back()
  expect(dismissed).toEqual([30, 20, 10, 0])
  expect(historyState.shouldBlock({ action: "GO" })).toBe(false)
  await act(async () => root.unmount())
})

const Dialogs = ({ close }: { close: (name: string) => void }) => {
  useBackDismissBlocker()
  useBackDismiss(true, () => close("first"), BACK_DISMISS_PRIORITY.dialog)
  useBackDismiss(true, () => close("second"), BACK_DISMISS_PRIORITY.dialog)
  return (
    <>
      <div data-dialog="true" />
      <div
        tabIndex={-1}
        role="menu"
        aria-label="Menu"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            close("menu")
          }
        }}
      />
    </>
  )
}
it("closes the menu before the newest of two dialogs", async () => {
  vi.stubGlobal("TVBro", {})
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const host = document.createElement("div")
  document.body.insertAdjacentElement("beforeend", host)
  const root = createRoot(host)
  const close = vi.fn<(name: string) => void>()
  const render = () => act(async () => root.render(<Dialogs close={close} />))
  await render()
  const dialog = host.querySelector("[data-dialog]")
  dialog?.setAttribute("role", "dialog")
  dialog?.addEventListener("keydown", () => close("dialog"))
  historyState.blocked = historyState.shouldBlock({ action: "GO" })
  await render()
  expect(close.mock.calls).toEqual([["menu"]])
  host.querySelector("[role=menu]")?.removeAttribute("role")
  await render()
  historyState.blocked = historyState.shouldBlock({ action: "BACK" })
  await render()
  expect(close.mock.calls).toEqual([["menu"], ["second"]])
  await act(async () => root.unmount())
  host.remove()
})
