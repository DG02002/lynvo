import {
  choices,
  literal,
  nonempty,
  numeric,
  struct,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

import { readApiResponseError } from "./api-errors"
import { requestSameOrigin } from "./api/client"
import { getBrowserDeviceName } from "./device-name"
import { takeEarlyResponse } from "./early-responses"
import { createExternalStore } from "./external-store"
import type { ExternalStore } from "./external-store"
import { getUserFacingErrorMessage } from "./user-facing-error"

const SOCKET_RETRY_DELAY_MS = 2000

const pairingSchema = struct({
  code: nonempty,
  pollSecret: nonempty,
  expiresAt: numeric,
})

const statusMessageSchema = struct({
  type: literal("pairing.status"),
  status: choices(["pending", "authorized", "consumed", "expired"]),
})

type DevicePairingState =
  | { readonly phase: "loading" }
  | { readonly phase: "pending"; readonly code: string }
  | { readonly phase: "approved" }
  | { readonly phase: "expired" }
  | { readonly phase: "error"; readonly message: string }

export interface DevicePairing {
  readonly store: ExternalStore<DevicePairingState>
  readonly start: () => () => void
}

const EXCHANGE_FAILURE =
  "This device couldn’t sign in. Generate a new code, then try again."
const CREATE_FAILURE =
  "The activation code couldn’t be created. Try generating a new code."

const postJson = async (
  path: string,
  payload: object,
  failureMessage: string
): Promise<Response> => {
  const response = await requestSameOrigin(path, {
    includeSessionIdentityHeaders: false,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    payload,
  })
  if (!response.ok) {
    throw await readApiResponseError(response, failureMessage)
  }
  return response
}

const createPairing = async () => {
  const response =
    (await takeEarlyResponse("deviceCode")) ??
    (await postJson(
      "/api/auth/device/code",
      { deviceName: getBrowserDeviceName() },
      CREATE_FAILURE
    ))
  if (!response.ok) {
    throw await readApiResponseError(response, CREATE_FAILURE)
  }
  return pairingSchema.parse(await response.json())
}

const openPairingSocket = (code: string): WebSocket => {
  const url = new URL("/api/auth/device/socket", window.location.href)
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:"
  url.searchParams.set("code", code)
  return new WebSocket(url)
}

const parseStatus = (data: unknown) => {
  try {
    const decoded = statusMessageSchema.decode(
      JSON.parse(typeof data === "string" ? data : "")
    )
    return decoded.ok ? decoded.success.status : undefined
  } catch {
    return undefined
  }
}

const failPairing = (
  store: ExternalStore<DevicePairingState>,
  error: unknown,
  message: string
) => {
  store.set({
    phase: "error",
    message: getUserFacingErrorMessage(error, message),
  })
}

const followPairing = (
  store: ExternalStore<DevicePairingState>,
  signal: AbortSignal,
  { code, pollSecret, expiresAt }: typeof pairingSchema.Type
): void => {
  store.set({ phase: "pending", code })

  let isSettled = false
  let retryTimer: number | undefined
  let socket: WebSocket | undefined
  const settle = () => {
    isSettled = true
    window.clearTimeout(retryTimer)
    window.clearTimeout(expiryTimer)
    socket?.close()
  }
  const expire = () => {
    settle()
    store.set({ phase: "expired" })
  }
  const expiryTimer = window.setTimeout(
    expire,
    Math.max(0, expiresAt - Date.now())
  )
  const signIn = async () => {
    settle()
    store.set({ phase: "approved" })
    try {
      await postJson(
        "/api/auth/device/exchange",
        { code, pollSecret },
        EXCHANGE_FAILURE
      )
      window.location.replace("/save?device_setup=true")
    } catch (error) {
      if (!signal.aborted) {
        failPairing(store, error, EXCHANGE_FAILURE)
      }
    }
  }
  const connect = () => {
    const current = openPairingSocket(code)
    socket = current
    current.addEventListener("open", () =>
      current.send(JSON.stringify({ pollSecret }))
    )
    current.addEventListener("message", (event: MessageEvent<unknown>) => {
      const status = parseStatus(event.data)
      if (isSettled || status === undefined || status === "pending") {
        return
      }
      if (status === "expired") {
        expire()
        return
      }
      void signIn()
    })
    current.addEventListener("close", () => {
      if (!isSettled) {
        retryTimer = window.setTimeout(connect, SOCKET_RETRY_DELAY_MS)
      }
    })
  }
  signal.addEventListener("abort", settle, { once: true })
  connect()
}

const runPairing = async (
  store: ExternalStore<DevicePairingState>,
  signal: AbortSignal
): Promise<void> => {
  store.set({ phase: "loading" })
  try {
    const pairing = await createPairing()
    if (!signal.aborted) {
      followPairing(store, signal, pairing)
    }
  } catch (error) {
    if (!signal.aborted) {
      failPairing(store, error, CREATE_FAILURE)
    }
  }
}

export const createDevicePairing = (): DevicePairing => {
  const store = createExternalStore<DevicePairingState>({ phase: "loading" })
  return {
    store,
    start: () => {
      const controller = new AbortController()
      queueMicrotask(() => {
        if (!controller.signal.aborted) {
          void runPairing(store, controller.signal)
        }
      })
      return () => controller.abort()
    },
  }
}
