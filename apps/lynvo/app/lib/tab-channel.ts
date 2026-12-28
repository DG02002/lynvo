import type { SyncOp } from "~shared/realtime-messages"

export type TabMessage =
  | { readonly type: "signed-out" }
  | {
      readonly type: "delta"
      readonly delta: {
        readonly fromVersion: number
        readonly version: number
        readonly ops: ReadonlyArray<SyncOp>
      }
    }

const CHANNEL_NAME = "lynvo-sync"

let channel: BroadcastChannel | undefined

const openChannel = (): BroadcastChannel | undefined => {
  if (!channel && typeof BroadcastChannel === "function") {
    channel = new BroadcastChannel(CHANNEL_NAME)
  }
  return channel
}

export const tellOtherTabs = (message: TabMessage): void =>
  openChannel()?.postMessage(message)

export const subscribeToTabMessages = (
  listener: (message: TabMessage) => void
): void => {
  openChannel()?.addEventListener(
    "message",
    (event: MessageEvent<TabMessage>) => listener(event.data)
  )
}
