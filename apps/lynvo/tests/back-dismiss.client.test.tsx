import { act } from "react"
import { createRoot } from "react-dom/client"
import { expect, it, vi, afterEach } from "vitest"

import { useBackDismiss, useBackDismissBlocker } from "~/hooks/use-back-dismiss"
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
const Surface = ({ level }: { level: number }) => {
  useBackDismiss(
    true,
    () => {
      dismissed.push(level)
    },
    level
  )
  return null
}
const Layout = ({ levels }: { levels: ReadonlyArray<number> }) => {
  useBackDismissBlocker()
  return levels.map((level) => <Surface key={level} level={level} />)
}
afterEach(() => vi.unstubAllGlobals())
it("handles only history exits and dismisses one layer at a time", async () => {
  vi.stubGlobal("TVBro", {})
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const root = createRoot(document.createElement("div"))
  const levels = [0, 10, 20, 30]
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
