import { act, StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, expect, it, vi } from "vitest"

import { DeviceLoginQr } from "~/components/auth/device-login-qr"

afterEach(() => vi.unstubAllGlobals())

class FakeSocket extends EventTarget {
  static readonly opened: Array<FakeSocket> = []
  isClosed = false

  constructor() {
    super()
    FakeSocket.opened.push(this)
  }

  close() {
    this.isClosed = true
    this.dispatchEvent(new Event("close"))
  }
}

it("asks for one pairing code in Strict Mode and leaves nothing behind", async () => {
  const requests: Array<string> = []
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("WebSocket", FakeSocket)
  const response = Promise.withResolvers<Response>()
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    requests.push(new URL(new Request(input).url).pathname)
    return response.promise
  })
  const reply = () =>
    response.resolve(
      Response.json({
        code: "ABCD-1234",
        pollSecret: "secret",
        expiresAt: Date.now() + 60_000,
      })
    )
  const container = document.createElement("div")
  const root = createRoot(container)
  await act(async () =>
    root.render(
      <StrictMode>
        <DeviceLoginQr />
      </StrictMode>
    )
  )
  const slots = [
    "[data-device-login-qr]",
    "[data-device-login-qr-image]",
    "[data-device-login-code] p:last-child",
  ]
  const originals = slots.map((selector) => container.querySelector(selector))
  await act(async () => reply())
  slots.forEach((selector, index) => {
    expect(originals[index]).not.toBeNull()
    expect(container.querySelector(selector)).toBe(originals[index])
  })
  expect(requests).toEqual(["/api/auth/device/code"])
  expect(FakeSocket.opened.map(({ isClosed }) => isClosed)).toEqual([false])
  expect(container.querySelector("[data-device-login-qr]")).not.toBeNull()
  await act(async () => root.unmount())
  expect(FakeSocket.opened.map(({ isClosed }) => isClosed)).toEqual([true])
})
