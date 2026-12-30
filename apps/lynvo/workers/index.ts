import {
  nonempty,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import type { Decoder } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import {
  enrichEvent,
  withWideEvent,
} from "@dg02002/lynvo-plugin-server-protocol/wide-event"
import { exports } from "cloudflare:workers"
import type { Context, MiddlewareHandler } from "hono"
import { Hono } from "hono/tiny"
import { LIBRARY_LIMIT_BYTES, STAY_ON_PAGE_PATH } from "~shared/constants"
import { serverPickRequestSchema } from "~shared/server-pick"

import {
  clearedSessionCookies,
  finishGoogleSignIn,
  readSession,
  signedInHintCookie,
  startGoogleSignIn,
  startSession,
} from "./auth"
import type { SessionToken } from "./auth"
import { runScheduled } from "./cron"
import { randomId, sha256Hex } from "./crypto"
import {
  createPairingCode,
  isPairingCode,
  PAIRING_TTL_MS,
} from "./device-pairing-do"
import { failure, failureResponse } from "./failure"
import { findPlaybackProblem, pickServer } from "./playback-check"
import { responseSecurityHeaders } from "./response-security-headers"
import {
  deleteAccount,
  listSessions,
  revokeOtherSessions,
  revokeSession,
} from "./sessions"
import { decideShare, readSharedUrl } from "./share"

export { DevicePairingRoom } from "./device-pairing-do"
export { UserRealtimeRoom } from "./user-account-do"

const SHARE_BODY_LIMIT_BYTES = 16 * 1024
const BODY_LIMIT_BYTES = 1024 * 1024
const LINKS_PATH = "/api/data/links/"
const RETRY_AFTER_SECONDS = 60
const LAST_SEEN_INTERVAL_MS = 60 * 60 * 1000
const PAIRING_ATTEMPTS = 5
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

interface AppEnvironment {
  readonly Bindings: Env
  readonly Variables: { requestId: string }
}
type AppContext = Context<AppEnvironment>

const rooms = () => exports.UserRealtimeRoom
const pairings = () => exports.DevicePairingRoom

const isSameOrigin = (request: Request): boolean => {
  const fetchSite = request.headers.get("Sec-Fetch-Site")
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return false
  }
  const origin = request.headers.get("Origin")
  return origin === null || origin === new URL(request.url).origin
}

const guardOrigin: MiddlewareHandler<AppEnvironment> = async (
  context,
  next
) => {
  const { method, path, raw } = context.req
  if (
    path !== "/api/share" &&
    (!SAFE_METHODS.has(method) || path === "/api/realtime") &&
    !isSameOrigin(raw)
  ) {
    throw failure("ForbiddenError", "You do not have access to this request.")
  }
  await next()
}

const tooLarge = () =>
  Response.json(
    { _tag: "ValidationError", message: "This request is too large." },
    { status: 413 }
  )

const limitBody: MiddlewareHandler<AppEnvironment> = async (context, next) => {
  const { body, headers } = context.req.raw
  let limitBytes = BODY_LIMIT_BYTES
  if (context.req.path === "/api/share") {
    limitBytes = SHARE_BODY_LIMIT_BYTES
  } else if (context.req.path.startsWith(LINKS_PATH)) {
    limitBytes += LIBRARY_LIMIT_BYTES
  }
  if (Number(headers.get("Content-Length")) > limitBytes) {
    context.res = tooLarge()
    return
  }
  if (!body) {
    await next()
    return
  }
  let receivedBytes = 0
  let isOverLimit = false
  const limited = body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform: (chunk, controller) => {
        receivedBytes += chunk.byteLength
        if (receivedBytes > limitBytes) {
          isOverLimit = true
          controller.error(new Error("This request is too large."))
          return
        }
        controller.enqueue(chunk)
      },
    })
  )
  context.req.raw = new Request(context.req.raw.url, {
    method: context.req.method,
    headers,
    body: limited,
    signal: context.req.raw.signal,
  })
  await next()
  if (isOverLimit) {
    context.res = tooLarge()
  }
}

const logRequest: MiddlewareHandler<AppEnvironment> = async (context, next) => {
  if (context.req.path === "/api/version") {
    await next()
    return
  }
  const { env, req } = context
  const requestId = crypto.randomUUID()
  context.set("requestId", requestId)
  await withWideEvent(
    {
      event: "http.request",
      requestId,
      service: "lynvo",
      route: req.path.replaceAll(/\/[\w-]{20,}(?=\/|$)/g, "/:id"),
      versionId: env.CF_VERSION_METADATA.id,
      versionTag: env.CF_VERSION_METADATA.tag,
    },
    { sampleRate: Number(env.LOG_SAMPLE_RATE) },
    async () => {
      enrichEvent({
        method: req.method,
        commitHash: env.COMMIT_HASH,
        client_country: req.header("CF-IPCountry"),
        ray: req.header("CF-Ray"),
      })
      await next()
      context.header("X-Request-Id", requestId)
      return context.res
    }
  )
}

const checkRate = async (limiter: RateLimit, key: string): Promise<void> => {
  const { success } = await limiter.limit({ key })
  if (!success) {
    enrichEvent({ rateLimited: true })
    throw failure(
      "UsageLimitError",
      "Too many requests. Try again later.",
      RETRY_AFTER_SECONDS
    )
  }
}

const clientKey = (context: AppContext): string =>
  context.req.header("CF-Connecting-IP") ?? "local"

const pickRoomLimiter = (context: AppContext): RateLimit | undefined => {
  const { path, method } = context.req
  if (path === "/api/extract") {
    return context.env.RL_EXTRACT
  }
  if (path === "/api/data/media-artwork") {
    return context.env.RL_ARTWORK
  }
  return SAFE_METHODS.has(method) ? undefined : context.env.RL_MUTATION
}

const readIdentity = async (context: AppContext): Promise<SessionToken> => {
  const session = await readSession(context.req.raw, context.env)
  if (!session) {
    throw failure("UnauthorizedError", "Session expired")
  }
  const expectedUserId =
    context.req.header("X-Lynvo-Expected-User-Id") ??
    context.req.query("expectedUserId")
  const expectedSessionId =
    context.req.header("X-Lynvo-Expected-Session-Id") ??
    context.req.query("expectedSessionId")
  if (
    (expectedUserId && expectedUserId !== session.userId) ||
    (expectedSessionId && expectedSessionId !== session.sessionId)
  ) {
    throw failure("UnauthorizedError", "Session identity changed")
  }
  enrichEvent({ userId: session.userId })
  return session
}

const requireActiveSession = async (
  context: AppContext
): Promise<SessionToken> => {
  const session = await readIdentity(context)
  const isActive = await rooms()
    .getByName(session.userId)
    .isSessionActive(session.userId, session.sessionId)
  if (!isActive) {
    throw failure("UnauthorizedError", "Session expired")
  }
  return session
}

const forwardToRoom = async (context: AppContext): Promise<Response> => {
  const session = await readIdentity(context)
  const limiter = pickRoomLimiter(context)
  if (limiter) {
    await checkRate(limiter, session.userId)
  }
  const headers = new Headers(context.req.raw.headers)
  if (!import.meta.env.DEV) {
    headers.delete("Cookie")
  }
  headers.set("X-Lynvo-User-Id", session.userId)
  headers.set("X-Lynvo-Session-Id", session.sessionId)
  headers.set("X-Request-Id", context.get("requestId"))
  if (context.req.path === "/api/realtime") {
    const now = Date.now()
    context.executionCtx.waitUntil(
      context.env.DB.prepare(
        "UPDATE sessions SET last_seen_at = ?2 WHERE id = ?1 AND last_seen_at < ?3"
      )
        .bind(session.sessionId, now, now - LAST_SEEN_INTERVAL_MS)
        .run()
    )
  }
  const response = await rooms()
    .getByName(session.userId)
    .fetch(new Request(context.req.raw, { headers }))
  return response.status === 101
    ? response
    : new Response(response.body, response)
}

const decodeBody = async <Value>(
  request: Request,
  schema: Decoder<Value>
): Promise<Value | undefined> => {
  try {
    const decoded = schema.decode(await request.json())
    return decoded.ok ? decoded.success : undefined
  } catch {
    return undefined
  }
}

const setCookies = (
  context: AppContext,
  cookies: ReadonlyArray<string>
): void => {
  for (const cookie of cookies) {
    context.header("Set-Cookie", cookie, { append: true })
  }
}

const app = new Hono<AppEnvironment>()

app.use("*", responseSecurityHeaders())
app.use("/api/*", logRequest)
app.use("/api/*", guardOrigin)
app.use("/api/*", limitBody)
app.use("/api/*", async (context, next) => {
  await next()
  if (context.res.status === 401) {
    setCookies(context, clearedSessionCookies(context.req.raw))
  }
})
app.onError((error) => {
  const response = failureResponse(error)
  if (response.status >= 500) {
    enrichEvent({ ok: false, errorMessage: error.message })
  }
  return response
})

app.get("/healthz", (context) =>
  context.json({
    ok: true,
    service: "lynvo",
    environment: context.env.ENVIRONMENT,
  })
)

app.get(STAY_ON_PAGE_PATH, (context) => context.body(null, 204))

app.get("/api/version", (context) =>
  context.json({
    buildTime: __BUILD_TIME__,
    commitHash: context.env.COMMIT_HASH,
    deploymentId: context.env.CF_VERSION_METADATA.id,
    serviceVersion: context.env.SERVICE_VERSION,
  })
)

app.get("/api/auth/sign-in/google", async (context) => {
  await checkRate(context.env.RL_AUTH, `sign-in:${clientKey(context)}`)
  return await startGoogleSignIn(context.req.raw, context.env)
})

app.get("/api/auth/callback/google", async (context) => {
  await checkRate(context.env.RL_AUTH, `callback:${clientKey(context)}`)
  return await finishGoogleSignIn(context.req.raw, context.env)
})

app.post("/api/auth/device/code", async (context) => {
  await checkRate(context.env.RL_AUTH, `device-code:${clientKey(context)}`)
  const input = await decodeBody(context.req.raw, struct({ deviceName: text }))
  if (!input) {
    throw failure("ValidationError", "Send a valid request.")
  }
  const deviceName = input.deviceName.trim().slice(0, 80) || "Unknown device"
  const pollSecret = randomId(32)
  const pairing = {
    secretDigest: await sha256Hex(pollSecret),
    deviceName,
    expiresAt: Date.now() + PAIRING_TTL_MS,
  }
  const open = async (attemptsLeft: number): Promise<string> => {
    const code = createPairingCode()
    if (await pairings().getByName(code).open(pairing)) {
      return code
    }
    if (attemptsLeft === 0) {
      throw failure(
        "BackendError",
        "Device sign-in is temporarily unavailable. Try again later."
      )
    }
    return await open(attemptsLeft - 1)
  }
  return context.json({
    code: await open(PAIRING_ATTEMPTS),
    pollSecret,
    expiresAt: pairing.expiresAt,
    deviceName,
  })
})

const ENTER_CODE_MESSAGE = "Enter the code shown on the device"
const USED_CODE_MESSAGE =
  "This code was used or has expired. Generate a new code."

const requirePairingCode = (code: string | undefined): string => {
  if (!code || !isPairingCode(code)) {
    throw failure("ValidationError", ENTER_CODE_MESSAGE)
  }
  return code
}

app.get("/api/auth/device/approval", async (context) => {
  const session = await requireActiveSession(context)
  await checkRate(context.env.RL_AUTH, `approval:${session.userId}`)
  const code = requirePairingCode(context.req.query("code"))
  const pairing = await pairings().getByName(code).summary()
  if (!pairing) {
    throw failure("NotFoundError", USED_CODE_MESSAGE)
  }
  return context.json({ code, ...pairing })
})

app.get("/api/auth/device/socket", async (context) => {
  await checkRate(context.env.RL_AUTH, `device-socket:${clientKey(context)}`)
  if (context.req.header("Upgrade")?.toLowerCase() !== "websocket") {
    throw failure("ValidationError", "Open this address as a WebSocket.")
  }
  const code = requirePairingCode(context.req.query("code"))
  return await pairings().getByName(code).fetch(context.req.raw)
})

app.post("/api/auth/device/authorize", async (context) => {
  const session = await requireActiveSession(context)
  await checkRate(context.env.RL_AUTH, `authorize:${session.userId}`)
  const input = await decodeBody(context.req.raw, struct({ code: nonempty }))
  const code = requirePairingCode(input ? input.code : undefined)
  const outcome = await pairings().getByName(code).authorize(session.userId)
  if (outcome !== "authorized") {
    throw failure("ValidationError", USED_CODE_MESSAGE)
  }
  return context.json({ success: true })
})

app.post("/api/auth/device/exchange", async (context) => {
  await checkRate(context.env.RL_AUTH, `exchange:${clientKey(context)}`)
  const input = await decodeBody(
    context.req.raw,
    struct({ code: nonempty, pollSecret: nonempty })
  )
  if (!input) {
    throw failure("ValidationError", "Send a valid request.")
  }
  const code = requirePairingCode(input.code)
  const approval = await pairings()
    .getByName(code)
    .exchange(await sha256Hex(input.pollSecret))
  if (!approval) {
    throw failure("ForbiddenError", USED_CODE_MESSAGE)
  }
  const { token, cookies } = await startSession(
    context.req.raw,
    context.env,
    approval
  )
  setCookies(context, cookies)
  return context.json({
    success: true,
    userId: token.userId,
    sessionId: token.sessionId,
  })
})

app.get("/api/auth/session/status", async (context) => {
  const session = await readSession(context.req.raw, context.env)
  const isActive =
    session !== null &&
    (await rooms()
      .getByName(session.userId)
      .isSessionActive(session.userId, session.sessionId))
  if (!session || !isActive) {
    setCookies(context, clearedSessionCookies(context.req.raw))
    return context.json({ status: "unauthenticated" })
  }
  const account = await context.env.DB.prepare(
    "SELECT email, display_name AS displayName, avatar_url AS avatarUrl FROM users WHERE id = ?1"
  )
    .bind(session.userId)
    .first<{
      email: string
      displayName: string | null
      avatarUrl: string | null
    }>()
  if (!account) {
    setCookies(context, clearedSessionCookies(context.req.raw))
    return context.json({ status: "unauthenticated" })
  }
  setCookies(context, [signedInHintCookie(context.req.raw)])
  return context.json({
    status: "authenticated",
    userId: session.userId,
    sessionId: session.sessionId,
    ...account,
  })
})

app.delete("/api/auth/session", async (context) => {
  const session = await readSession(context.req.raw, context.env)
  if (session) {
    await readIdentity(context)
    await revokeSession(context.env, rooms(), session)
  }
  setCookies(context, clearedSessionCookies(context.req.raw))
  return context.body(null, 204)
})

app.get("/api/settings/security/sessions", async (context) => {
  const session = await requireActiveSession(context)
  return context.json(await listSessions(context.env.DB, session))
})

app.delete("/api/settings/security/sessions", async (context) => {
  const session = await requireActiveSession(context)
  await checkRate(context.env.RL_MUTATION, session.userId)
  await revokeOtherSessions(context.env, rooms(), session)
  return context.json({ success: true })
})

app.delete("/api/settings/security/sessions/:id", async (context) => {
  const session = await requireActiveSession(context)
  await checkRate(context.env.RL_MUTATION, session.userId)
  const wasRevoked = await revokeSession(context.env, rooms(), {
    userId: session.userId,
    sessionId: context.req.param("id"),
  })
  if (!wasRevoked) {
    throw failure("NotFoundError", "Session not found")
  }
  return context.json({ success: true })
})

app.delete("/api/settings/security/account", async (context) => {
  const session = await requireActiveSession(context)
  await checkRate(context.env.RL_MUTATION, session.userId)
  const input = await decodeBody(
    context.req.raw,
    struct({ confirmEmail: text })
  )
  await deleteAccount(context.env, rooms(), {
    userId: session.userId,
    confirmEmail: input ? input.confirmEmail : "",
  })
  setCookies(context, clearedSessionCookies(context.req.raw))
  return context.json({ success: true })
})

app.post("/api/share", async (context) => {
  const toSave = () => context.redirect("/save", 303)
  if (
    !context.req
      .header("Content-Type")
      ?.startsWith("application/x-www-form-urlencoded")
  ) {
    return toSave()
  }
  const url = readSharedUrl(await context.req.raw.formData())
  const session = await readSession(context.req.raw, context.env)
  const fetchSite = context.req.header("Sec-Fetch-Site")
  const outcome = decideShare({
    url,
    signedIn: session !== null,
    fetchSite,
    origin: context.req.header("Origin"),
    requestOrigin: new URL(context.req.url).origin,
  })
  enrichEvent({
    shareOutcome: outcome.kind,
    shareFetchSite: fetchSite ?? "missing",
    shareSignedIn: session !== null,
  })
  if (outcome.kind === "redirect" || !session) {
    return context.redirect(
      outcome.kind === "redirect" ? outcome.location : "/save",
      303
    )
  }
  await checkRate(context.env.RL_MUTATION, session.userId)
  const savedId = await rooms()
    .getByName(session.userId)
    .saveShared(session.userId, session.sessionId, outcome.url)
  if (!savedId) {
    setCookies(context, clearedSessionCookies(context.req.raw))
  }
  return context.redirect(
    savedId
      ? `/save?saved=${encodeURIComponent(savedId)}`
      : `/auth/log-in#share=${encodeURIComponent(outcome.url)}`,
    303
  )
})

app.post("/api/playback/check", async (context) => {
  const session = await requireActiveSession(context)
  await checkRate(context.env.RL_EXTRACT, `playback:${session.userId}`)
  const input = await decodeBody(context.req.raw, struct({ url: nonempty }))
  if (!input) {
    throw failure("ValidationError", "Send a valid request.")
  }
  const problem = await findPlaybackProblem(input.url)
  enrichEvent({ playbackProblem: problem })
  return context.json({ problem })
})

app.post("/api/playback/pick", async (context) => {
  const session = await requireActiveSession(context)
  await checkRate(context.env.RL_EXTRACT, `playback:${session.userId}`)
  const input = await decodeBody(context.req.raw, serverPickRequestSchema)
  if (!input) {
    throw failure("ValidationError", "Send a valid request.")
  }
  const pick = await pickServer(input.servers)
  enrichEvent({
    serversChecked: input.servers.length,
    serverPicked: !!pick.picked,
  })
  return context.json(pick)
})

app.all("/api/*", forwardToRoom)
app.notFound((context) => context.env.ASSETS.fetch(context.req.raw))

export default {
  fetch: app.fetch,
  scheduled: (controller, env) => runScheduled(controller, env, rooms()),
} satisfies ExportedHandler<Env>
