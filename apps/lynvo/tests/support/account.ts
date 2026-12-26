import { env, exports } from "cloudflare:workers"
import { serverMessageSchema } from "~shared/realtime-messages"
import type { ServerMessage } from "~shared/realtime-messages"

import { createSessionCookie } from "../../workers/auth"

export const ORIGIN = "https://lynvo.test"
export const HOUR_MS = 60 * 60 * 1000
export const DAY_MS = 24 * HOUR_MS

export const createUser = async (
  userId = `user-${crypto.randomUUID()}`,
  columns: Readonly<Record<string, string | number>> = {}
): Promise<string> => {
  const row = {
    id: userId,
    google_subject: `google-${userId}`,
    email: `${userId}@example.com`,
    created_at: Date.now(),
    ...columns,
  }
  await insertRow("users", row)
  return userId
}

export const insertRow = async (
  table: string,
  row: Readonly<Record<string, string | number | null>>
): Promise<void> => {
  const names = Object.keys(row)
  await env.DB.prepare(
    `INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`
  )
    .bind(...Object.values(row))
    .run()
}

export const createSession = async (
  userId: string,
  sessionId = `session-${crypto.randomUUID()}`
): Promise<{ sessionId: string; cookie: string }> => {
  const expiresAt = Date.now() + DAY_MS
  await insertRow("sessions", {
    id: sessionId,
    user_id: userId,
    created_at: Date.now(),
    last_seen_at: Date.now(),
    expires_at: expiresAt,
    device_name: "Test device",
  })
  const cookie = await createSessionCookie(new Request(ORIGIN), env, {
    sessionId,
    userId,
    expiresAt,
  })
  return { sessionId, cookie: cookie.split(";")[0] ?? "" }
}

export const sendToWorker = (
  path: string,
  init: {
    readonly method?: string
    readonly cookie?: string
    readonly body?: object
    readonly headers?: Readonly<Record<string, string>>
  } = {}
): Promise<Response> =>
  exports.default.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      redirect: "manual",
      headers: {
        Origin: ORIGIN,
        "Sec-Fetch-Site": "same-origin",
        "CF-Connecting-IP": crypto.randomUUID(),
        ...(init.cookie && { Cookie: init.cookie }),
        ...(init.body && { "Content-Type": "application/json" }),
        ...init.headers,
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    })
  )

export const openRoom = (userId: string, sessionId = "session-1") => {
  const stub = exports.UserRealtimeRoom.getByName(userId)
  const send = (path: string, body?: object, method = body ? "POST" : "GET") =>
    stub.fetch(`${ORIGIN}${path}`, {
      method,
      headers: {
        "X-Lynvo-User-Id": userId,
        "X-Lynvo-Session-Id": sessionId,
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  return { stub, send }
}

export const listen = <Message>(
  socket: WebSocket,
  parse: (value: unknown) => Message
) => {
  const received: Array<Message> = []
  const checks = new Set<() => void>()
  let closeCode: number | undefined
  const recheck = () => {
    for (const check of checks) {
      check()
    }
  }
  socket.addEventListener("message", (event) => {
    received.push(parse(JSON.parse(String(event.data))))
    recheck()
  })
  socket.addEventListener("close", (event) => {
    closeCode = event.code
    recheck()
  })
  socket.accept()
  const until = <Result>(read: () => Result | undefined): Promise<Result> => {
    const { promise, resolve } = Promise.withResolvers<Result>()
    const check = () => {
      const result = read()
      if (result !== undefined) {
        checks.delete(check)
        resolve(result)
      }
    }
    checks.add(check)
    check()
    return promise
  }
  return {
    received,
    until,
    closed: () => until(() => closeCode),
    find: (matches: (message: Message) => boolean) =>
      until(() => received.find(matches)),
    send: (message: object) => socket.send(JSON.stringify(message)),
    close: () => socket.close(1000, "done"),
  }
}

export const connect = async (
  userId: string,
  options: {
    readonly sessionId?: string
    readonly receiverId?: string
    readonly sinceVersion?: number
  } = {}
) => {
  const sessionId = options.sessionId ?? "session-1"
  const params = new URLSearchParams({
    receiverId: options.receiverId ?? "receiver-1",
    deviceName: "Living room",
  })
  if (options.sinceVersion !== undefined) {
    params.set("sinceVersion", String(options.sinceVersion))
  }
  const response = await exports.UserRealtimeRoom.getByName(userId).fetch(
    `${ORIGIN}/api/realtime?${params}`,
    {
      headers: {
        Upgrade: "websocket",
        "X-Lynvo-User-Id": userId,
        "X-Lynvo-Session-Id": sessionId,
      },
    }
  )
  if (!response.webSocket) {
    throw new Error(`The socket did not open: HTTP ${response.status}`)
  }
  const channel = listen<ServerMessage>(response.webSocket, (value) =>
    serverMessageSchema.parse(value)
  )
  const hello = await channel.until(() =>
    channel.received.find((message) => message.type === "session_hello")
  )
  return { ...channel, hello }
}

export const EMPTY_META = JSON.stringify({
  schemaVersion: 3,
  source: {},
  extraction: { extractedLinks: [] },
  playback: { openedUrls: [] },
})

export const saveBody = (
  url: string,
  operationId: string = crypto.randomUUID()
) => ({
  operationId,
  url,
  meta: EMPTY_META,
})
