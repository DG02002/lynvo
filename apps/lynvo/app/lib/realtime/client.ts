import type { PlayerPreferences } from "~shared/player-preferences"
import type {
  ClientMessage,
  Receiver,
  ServerMessage,
} from "~shared/realtime-messages"

import { createUuid } from "~/lib/create-uuid"
import { getBrowserDeviceName } from "~/lib/device-name"
import { createExternalStore } from "~/lib/external-store"
import { bindSessionIdentityToUrl } from "~/lib/session-identity"

import { createRealtimeConnection } from "./connection"
import type {
  RealtimeConnection,
  RealtimeSocket,
  RealtimeSocketHandlers,
} from "./connection"

export type RealtimeStatus = "connecting" | "connected" | "offline"

interface ExtractionProgress {
  readonly step: string
  readonly resolvedCount: number
}

export const pageReceiverId = createUuid()

export const realtimeStatusStore =
  createExternalStore<RealtimeStatus>("connecting")
const receiversStore = createExternalStore<ReadonlyArray<Receiver>>([])
export const serverPlayerPreferencesStore = createExternalStore<
  PlayerPreferences | undefined
>(undefined)
export const serverBuildTimeStore = createExternalStore<string | undefined>(
  undefined
)
const extractionProgressStore = createExternalStore<
  ReadonlyMap<string, ExtractionProgress>
>(new Map())

const messageListeners = new Set<(message: ServerMessage) => void>()

export const subscribeToServerMessages = (
  listener: (message: ServerMessage) => void
): (() => void) => {
  messageListeners.add(listener)
  return () => {
    messageListeners.delete(listener)
  }
}

const recordProgress = (
  message: Extract<ServerMessage, { type: "extraction.progress" }>
): void => {
  const next = new Map(extractionProgressStore.getSnapshot())
  if (message.state === "running" || message.state === "pending") {
    next.set(message.linkId, {
      step: message.step,
      resolvedCount: message.resolvedCount,
    })
  } else {
    next.delete(message.linkId)
  }
  extractionProgressStore.set(next)
}

const receive = (message: ServerMessage): void => {
  switch (message.type) {
    case "session_hello":
      receiversStore.set(message.receivers)
      serverPlayerPreferencesStore.set(message.playerPreferences)
      serverBuildTimeStore.set(message.buildTime)
      break
    case "presence.changed":
      receiversStore.set(message.receivers)
      break
    case "extraction.progress":
      recordProgress(message)
      break
    default:
      break
  }
  for (const listener of messageListeners) {
    listener(message)
  }
}

const toRealtimeUrl = (sinceVersion: number | undefined): URL => {
  const url = bindSessionIdentityToUrl(
    new URL("/api/realtime", window.location.href)
  )
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:"
  url.searchParams.set("receiverId", pageReceiverId)
  url.searchParams.set("deviceName", getBrowserDeviceName())
  if (sinceVersion !== undefined) {
    url.searchParams.set("sinceVersion", String(sinceVersion))
  }
  return url
}

const openBrowserSocket = (
  url: URL,
  { onOpen, onText, onClose }: RealtimeSocketHandlers
): RealtimeSocket => {
  const socket = new WebSocket(url)
  socket.addEventListener("open", onOpen)
  socket.addEventListener("message", (event: MessageEvent<unknown>) => {
    if (typeof event.data === "string") {
      onText(event.data)
    }
  })
  socket.addEventListener("close", (event) => onClose(event.code))
  return {
    send: (data) => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(data)
      }
    },
    close: () => socket.close(),
  }
}

let connection: RealtimeConnection | undefined

export interface RealtimeClientOptions {
  readonly getSinceVersion: () => number | undefined
  readonly onRefused: () => void
  readonly onSessionEnded: () => void
}

const handleVisibility = (): void => {
  if (document.visibilityState === "visible") {
    connection?.reconnectNow()
    connection?.checkNow()
  }
}

const handleOnline = (): void => connection?.reconnectNow()

export const startRealtime = ({
  getSinceVersion,
  onRefused,
  onSessionEnded,
}: RealtimeClientOptions): void => {
  if (connection) {
    return
  }
  connection = createRealtimeConnection({
    openSocket: (handlers) =>
      openBrowserSocket(toRealtimeUrl(getSinceVersion()), handlers),
    clock: {
      setTimeout: (callback, delayMs) => window.setTimeout(callback, delayMs),
      clearTimeout: (timer) => window.clearTimeout(timer),
      random: Math.random,
    },
    onMessage: receive,
    onStatus: realtimeStatusStore.set,
    onRefused,
    onSessionEnded,
  })
  connection.start()
  window.addEventListener("online", handleOnline)
  document.addEventListener("visibilitychange", handleVisibility)
}

export const stopRealtime = (): void => {
  connection?.stop()
  connection = undefined
  window.removeEventListener("online", handleOnline)
  document.removeEventListener("visibilitychange", handleVisibility)
  receiversStore.set([])
  extractionProgressStore.set(new Map())
}

export const sendToServer = (message: ClientMessage): boolean =>
  connection?.send(message) ?? false

export const refreshReceivers = (): void => {
  connection?.reconnectNow()
  connection?.checkNow()
}
