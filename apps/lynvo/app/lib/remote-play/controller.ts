import type {
  ClientMessage,
  Receiver,
  RemotePlaybackIntent,
  ServerMessage,
} from "~shared/realtime-messages"

import { createExternalStore } from "~/lib/external-store"

const HANDLED_COMMAND_LIMIT = 50

export interface RemoteDevice {
  readonly id: string
  readonly name: string
}

export interface RemotePlayState {
  readonly target: RemoteDevice | null
  readonly receivers: ReadonlyArray<RemoteDevice>
  readonly controllers: ReadonlyArray<RemoteDevice>
}

export type RemotePlayOutcome =
  | { readonly type: "connected"; readonly deviceName: string }
  | { readonly type: "disconnected" }
  | { readonly type: "send-failed"; readonly error: unknown }
  | { readonly type: "delivery-failed"; readonly message?: string }
  | { readonly type: "open-failed" }

export interface RemotePlayDependencies {
  readonly receiverId: string
  readonly send: (message: ClientMessage) => boolean
  readonly postPlay: (input: {
    readonly commandId: string
    readonly targetId: string
    readonly intent: RemotePlaybackIntent
  }) => Promise<void>
  readonly open: (
    intent: RemotePlaybackIntent
  ) => Promise<{ readonly accepted: boolean }>
  readonly loadTarget: () => RemoteDevice | undefined
  readonly saveTarget: (target: RemoteDevice | null) => void | boolean
  readonly notify: (outcome: RemotePlayOutcome) => void
}

const toDevice = ({ id, deviceName }: Receiver): RemoteDevice => ({
  id,
  name: deviceName || "Unnamed device",
})

export const createRemotePlayController = ({
  receiverId,
  send,
  postPlay,
  open,
  loadTarget,
  saveTarget,
  notify,
}: RemotePlayDependencies) => {
  const store = createExternalStore<RemotePlayState>({
    target: null,
    receivers: [],
    controllers: [],
  })
  const outcomes = new Map<string, { ok: boolean; error?: string }>()
  const opening = new Set<string>()
  const sentCommands = new Set<string>()
  let isTargetAnnounced = false
  let isTargetRestored = false

  const setTarget = (target: RemoteDevice | null): void => {
    saveTarget(target)
    isTargetAnnounced = false
    isTargetRestored = false
    store.set({ ...store.getSnapshot(), target })
  }

  const syncReceivers = (receivers: ReadonlyArray<Receiver>): void => {
    const self = receivers.find((device) => device.receiverId === receiverId)
    const others = receivers.filter(
      (device) => device.receiverId !== receiverId
    )
    const { target } = store.getSnapshot()
    store.set({
      target,
      receivers: others.map(toDevice),
      controllers: others.flatMap((device) =>
        self && device.controls === self.id ? [toDevice(device)] : []
      ),
    })
    if (!target) {
      return
    }
    const isPresent = others.some((device) => device.id === target.id)
    if (self?.controls === target.id && isPresent) {
      isTargetAnnounced = true
      isTargetRestored = false
      return
    }
    if (isTargetAnnounced || !isPresent) {
      const isSilent = isTargetRestored
      setTarget(null)
      if (!isSilent) {
        notify({ type: "disconnected" })
      }
      return
    }
    send({ type: "remote.control", targetId: target.id })
  }

  const acknowledge = (commandId: string): void => {
    const outcome = outcomes.get(commandId)
    if (outcome) {
      send({ type: "remote.ack", commandId, ...outcome })
    }
  }

  const rememberOutcome = (
    commandId: string,
    outcome: { ok: boolean; error?: string }
  ): void => {
    outcomes.set(commandId, outcome)
    const oldest = outcomes.keys().next()
    if (outcomes.size > HANDLED_COMMAND_LIMIT && !oldest.done) {
      outcomes.delete(oldest.value)
    }
    acknowledge(commandId)
  }

  const playHere = async (
    commandId: string,
    intent: RemotePlaybackIntent
  ): Promise<void> => {
    if (outcomes.has(commandId)) {
      acknowledge(commandId)
      return
    }
    if (opening.has(commandId)) {
      return
    }
    opening.add(commandId)
    try {
      const { accepted } = await open(intent)
      if (accepted) {
        rememberOutcome(commandId, { ok: true })
        return
      }
      rememberOutcome(commandId, {
        ok: false,
        error: "The player couldn’t be opened on that device.",
      })
      notify({ type: "open-failed" })
    } catch {
      rememberOutcome(commandId, {
        ok: false,
        error: "The link couldn’t be opened on that device.",
      })
      notify({ type: "open-failed" })
    } finally {
      opening.delete(commandId)
    }
  }

  return {
    getState: store.getSnapshot,
    subscribe: store.subscribe,
    restore: (): void => {
      const target = loadTarget() ?? null
      isTargetRestored = target !== null
      store.set({ ...store.getSnapshot(), target })
    },
    connect: (target: RemoteDevice): void => {
      if (store.getSnapshot().target?.id === target.id) {
        return
      }
      setTarget(target)
      send({ type: "remote.control", targetId: target.id })
      notify({ type: "connected", deviceName: target.name })
    },
    disconnect: (): void => {
      if (!store.getSnapshot().target) {
        return
      }
      setTarget(null)
      send({ type: "remote.control", targetId: null })
      notify({ type: "disconnected" })
    },
    releaseControllers: (): void => {
      send({ type: "remote.release" })
      store.set({ ...store.getSnapshot(), controllers: [] })
      notify({ type: "disconnected" })
    },
    play: async (intent: RemotePlaybackIntent): Promise<void> => {
      const { target } = store.getSnapshot()
      if (!target) {
        return
      }
      const commandId = crypto.randomUUID()
      sentCommands.add(commandId)
      try {
        await postPlay({ commandId, targetId: target.id, intent })
      } catch (error) {
        sentCommands.delete(commandId)
        notify({ type: "send-failed", error })
        throw error
      }
    },
    receive: (message: ServerMessage): void => {
      switch (message.type) {
        case "session_hello":
          isTargetAnnounced = false
          syncReceivers(message.receivers)
          for (const command of message.pendingRemoteCommands) {
            void playHere(command.commandId, command.intent)
          }
          break
        case "presence.changed":
          syncReceivers(message.receivers)
          break
        case "remote.play":
          void playHere(message.commandId, message.intent)
          break
        case "remote.status":
          if (
            message.status !== "queued" &&
            sentCommands.delete(message.commandId) &&
            message.status === "failed"
          ) {
            notify({ type: "delivery-failed", message: message.error })
          }
          break
        default:
          break
      }
    },
  }
}

export type RemotePlayController = ReturnType<typeof createRemotePlayController>
