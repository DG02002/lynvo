import { it, expect, vi, onTestFinished } from "vitest"

import { prefersLessData } from "~/lib/prefers-less-data"

it.each([
  [{ saveData: true }, true],
  [{ effectiveType: "slow-2g" }, true],
  [{ effectiveType: "2g" }, true],
  [{ effectiveType: "3g" }, true],
  [{ effectiveType: "4g", downlink: 1.6, rtt: 150 }, true],
  [{ effectiveType: "4g", downlink: 8, rtt: 400 }, true],
  [{ effectiveType: "4g", downlink: 8, rtt: 50 }, false],
  [undefined, false],
] as const)("checks the current network hint %j", (connection, expected) => {
  vi.stubGlobal("navigator", { connection })
  onTestFinished(() => {
    vi.unstubAllGlobals()
  })
  expect(prefersLessData()).toBe(expected)
})
