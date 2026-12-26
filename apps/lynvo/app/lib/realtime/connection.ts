import { serverMessageSchema } from "~shared/realtime-messages"
import type { ClientMessage, ServerMessage } from "~shared/realtime-messages"

const HEARTBEAT_INTERVAL_MS = 25_000
const HEARTBEAT_TIMEOUT_MS = 10_000
const RECONNECT_BASE_MS = 500
const RECONNECT_LIMIT_MS = 30_000
const SESSION_REVOKED_CODE = 4001
const ACCOUNT_ERASED_CODE = 4401

export interface RealtimeClock {
  readonly setTimeout: (callback: () => void, delayMs: number) => number
  readonly clearTimeout: (timer: number) => void
  readonly random: () => number
}

export interface RealtimeSocket {
  readonly send: (data: string) => void
  readonly close: () => void
}

export interface RealtimeSocketHandlers {
  readonly onOpen: () => void
  readonly onText: (data: string) => void
  readonly onClose: (code: number) => void
}

export interface RealtimeConnectionOptions {
  readonly openSocket: (handlers: RealtimeSocketHandlers) => RealtimeSocket
  readonly clock: RealtimeClock
  readonly onMessage: (message: ServerMessage) => void
  readonly onStatus: (status: "connecting" | "connected" | "offline") => void
  readonly onRefused: () => void
  readonly onSessionEnded: () => void
}

const parseMessage = (data: string): ServerMessage | undefined => {
  try {
    const decoded = serverMessageSchema.decode(JSON.parse(data))
    return decoded.ok ? decoded.success : undefined
  } catch {
    return undefined
  }
}

export const createRealtimeConnection = ({
  openSocket,
  clock,
  onMessage,
  onStatus,
  onRefused,
  onSessionEnded,
}: RealtimeConnectionOptions) => {
  let socket: RealtimeSocket | undefined
  let generation = 0
  let attempt = 0
  let isRunning = false
  let isOpen = false
  let timer: number | undefined

  const schedule = (callback: () => void, delayMs: number): void => {
    if (timer !== undefined) {
      clock.clearTimeout(timer)
    }
    timer = clock.setTimeout(callback, delayMs)
  }

  const cancelTimer = (): void => {
    if (timer !== undefined) {
      clock.clearTimeout(timer)
      timer = undefined
    }
  }

  const drop = (): void => {
    generation += 1
    isOpen = false
    const previous = socket
    socket = undefined
    previous?.close()
  }

  const retryLater = (): void => {
    const ceiling = Math.min(
      RECONNECT_LIMIT_MS,
      RECONNECT_BASE_MS * 2 ** Math.min(attempt, 6)
    )
    attempt += 1
    onStatus("offline")
    schedule(connect, ceiling / 2 + (ceiling / 2) * clock.random())
  }

  const expectPong = (): void => {
    schedule(() => {
      drop()
      retryLater()
    }, HEARTBEAT_TIMEOUT_MS)
  }

  const beat = (): void => {
    schedule(() => {
      socket?.send("ping")
      expectPong()
    }, HEARTBEAT_INTERVAL_MS)
  }

  const connect = (): void => {
    if (!isRunning) {
      return
    }
    drop()
    const current = generation
    onStatus("connecting")
    expectPong()
    socket = openSocket({
      onOpen: () => {
        if (current === generation) {
          isOpen = true
          attempt = 0
          onStatus("connected")
          beat()
        }
      },
      onText: (data) => {
        if (current !== generation) {
          return
        }
        beat()
        if (data === "pong") {
          return
        }
        const message = parseMessage(data)
        if (message) {
          onMessage(message)
        }
      },
      onClose: (code) => {
        if (current !== generation) {
          return
        }
        const wasOpen = isOpen
        generation += 1
        isOpen = false
        socket = undefined
        if (code === SESSION_REVOKED_CODE || code === ACCOUNT_ERASED_CODE) {
          stop()
          onSessionEnded()
          return
        }
        if (!wasOpen) {
          onRefused()
        }
        if (isRunning) {
          retryLater()
        }
      },
    })
  }

  const stop = (): void => {
    isRunning = false
    cancelTimer()
    drop()
  }

  return {
    start: (): void => {
      if (!isRunning) {
        isRunning = true
        attempt = 0
        connect()
      }
    },
    stop,
    reconnectNow: (): void => {
      if (isRunning && !isOpen) {
        attempt = 0
        connect()
      }
    },
    checkNow: (): void => {
      if (isRunning && isOpen) {
        socket?.send("ping")
        expectPong()
      }
    },
    send: (message: ClientMessage): boolean => {
      if (!isOpen || !socket) {
        return false
      }
      socket.send(JSON.stringify(message))
      return true
    },
  }
}

export type RealtimeConnection = ReturnType<typeof createRealtimeConnection>
