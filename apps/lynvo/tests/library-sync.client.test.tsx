import { expect, it, vi } from "vitest"

import { libraryStore, startLibrary } from "~/features/links/use-links/library"
import { sendToServer } from "~/lib/realtime/client"
import { subscribeToTabMessages, tellOtherTabs } from "~/lib/tab-channel"

vi.mock("~/lib/realtime/client", () => ({
  sendToServer: vi.fn(() => true),
  subscribeToServerMessages: vi.fn(),
}))
vi.mock("~/lib/tab-channel", () => ({
  subscribeToTabMessages: vi.fn(),
  tellOtherTabs: vi.fn(),
}))
vi.mock("~/lib/when-idle", () => ({ whenIdle: vi.fn() }))

it("requests missing changes when another tab sends a later version", async () => {
  libraryStore.applySnapshot({ links: [], version: 3 })
  await startLibrary()
  const [[receive]] = vi.mocked(subscribeToTabMessages).mock.calls
  receive({
    type: "delta",
    delta: { fromVersion: 5, version: 6, ops: [{ kind: "clear" }] },
  })
  expect(sendToServer).toHaveBeenCalledWith({
    type: "sync.resync",
    sinceVersion: 3,
  })
  expect(tellOtherTabs).not.toHaveBeenCalled()
})
