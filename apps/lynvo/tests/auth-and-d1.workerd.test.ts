import { env, exports } from "cloudflare:workers"
import { afterEach, expect, it, vi } from "vitest"
import { LIBRARY_LIMIT_BYTES } from "~shared/constants"

import { signSession } from "../workers/auth"
import { runScheduled } from "../workers/cron"
import {
  createSession,
  createUser,
  DAY_MS,
  insertRow,
  listen,
  ORIGIN,
  saveBody,
  sendToWorker,
} from "./support/account"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const signIn = async () => {
  const userId = await createUser()
  return { userId, ...(await createSession(userId)) }
}

const readCookies = (response: Response): string =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0] ?? "")
    .join("; ")

const encodeToken = (claims: object): string =>
  `header.${new TextEncoder().encode(JSON.stringify(claims)).toBase64({ alphabet: "base64url" })}.signature`

const signInWithGoogle = async (claims: object, returnTo = "/save") => {
  const start = await sendToWorker(
    `/api/auth/sign-in/google?returnTo=${encodeURIComponent(returnTo)}`
  )
  const authorizeUrl = new URL(start.headers.get("Location") ?? "")
  const { promise: exchanged, resolve } =
    Promise.withResolvers<URLSearchParams>()
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      resolve(new URLSearchParams(await new Request(input, init).text()))
      return Response.json({
        id_token: encodeToken({
          iss: "https://accounts.google.com",
          aud: "test-client",
          exp: Date.now() / 1000 + 60,
          email_verified: true,
          ...claims,
        }),
      })
    }
  )
  const finish = (state = authorizeUrl.searchParams.get("state") ?? "") =>
    sendToWorker(`/api/auth/callback/google?code=code-1&state=${state}`, {
      cookie: readCookies(start),
    })
  return { authorizeUrl, exchanged, finish }
}

it("signs in with Google, proves the code exchange, and returns to the page", async () => {
  const subject = crypto.randomUUID()
  const claims = { sub: subject, email: `${subject}@example.com` }
  const flow = await signInWithGoogle(claims, "/save/films")
  const response = await flow.finish()
  expect(response.headers.get("Location")).toBe("/save/films")
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode((await flow.exchanged).get("code_verifier") ?? "")
  )
  expect(
    new Uint8Array(digest).toBase64({
      alphabet: "base64url",
      omitPadding: true,
    })
  ).toBe(flow.authorizeUrl.searchParams.get("code_challenge"))
  const status = await sendToWorker("/api/auth/session/status", {
    cookie: readCookies(response),
  })
  expect(await status.json()).toMatchObject({
    status: "authenticated",
    email: claims.email,
  })
  const again = await (await signInWithGoogle(claims)).finish()
  expect(again.status).toBe(302)
  const { results } = await env.DB.prepare(
    "SELECT id FROM users WHERE google_subject = ?1"
  )
    .bind(subject)
    .all()
  expect(results).toHaveLength(1)
})

it.each([
  ["a forged state", {}, "forged", "state"],
  [
    "an unverified email",
    { email_verified: false },
    undefined,
    "invalid_token",
  ],
  ["another app's token", { aud: "other" }, undefined, "invalid_token"],
  ["an expired token", { exp: 1 }, undefined, "invalid_token"],
])("refuses %s", async (_name, claims, state, reason) => {
  const flow = await signInWithGoogle({
    sub: crypto.randomUUID(),
    email: "a@example.com",
    ...claims,
  })
  const response = await flow.finish(state)
  expect(response.headers.get("Location")).toBe(`/auth/log-in?error=${reason}`)
  expect(readCookies(response)).not.toContain("session=")
})

it.each([
  "//evil.example",
  String.raw`/\evil.example`,
  "https://evil.example",
  "/a\nb",
])("never returns to %j after sign-in", async (returnTo) => {
  const flow = await signInWithGoogle(
    { sub: crypto.randomUUID(), email: "a@example.com" },
    returnTo
  )
  const location = (await flow.finish()).headers.get("Location") ?? ""
  expect(new URL(location, ORIGIN).origin).toBe(ORIGIN)
  expect(location).not.toContain("evil")
})

it("rejects changed, expired, and unsigned cookies and clears them", async () => {
  const { userId, sessionId, cookie } = await signIn()
  const expired = await signSession(env, { userId, sessionId, expiresAt: 1 })
  const cookies = [
    cookie.replace(userId, "someone-else"),
    `${cookie}x`,
    `__Host-session=${expired}`,
    "__Host-session=nonsense",
  ]
  const responses = await Promise.all(
    cookies.map((value) => sendToWorker("/api/data/links", { cookie: value }))
  )
  expect(responses.map(({ status }) => status)).toEqual([401, 401, 401, 401])
  for (const response of responses) {
    expect(response.headers.get("Set-Cookie")).toContain("Max-Age=0")
  }
  const valid = await sendToWorker("/api/data/links", { cookie })
  expect(valid.status).toBe(200)
  expect(valid.headers.get("Cache-Control")).toContain("no-store")
})

it("pairs a TV over a socket and gives it exactly one session", async () => {
  const { userId, cookie } = await signIn()
  const created = await sendToWorker("/api/auth/device/code", {
    body: { deviceName: "Living room TV" },
  })
  const { code, pollSecret } = await created.json<{
    code: string
    pollSecret: string
  }>()
  const opened = await sendToWorker(`/api/auth/device/socket?code=${code}`, {
    headers: { Upgrade: "websocket" },
  })
  if (!opened.webSocket) {
    throw new Error("The pairing socket did not open")
  }
  const tv = listen(opened.webSocket, (value) => value)
  tv.send({ pollSecret })
  await tv.until(() => (tv.received.length > 0 ? true : undefined))
  const approval = await sendToWorker(
    `/api/auth/device/approval?code=${code}`,
    { cookie }
  )
  expect(await approval.json()).toMatchObject({
    deviceName: "Living room TV",
    status: "pending",
  })
  await sendToWorker("/api/auth/device/authorize", { cookie, body: { code } })
  await tv.until(() => (tv.received.length > 1 ? true : undefined))
  expect(tv.received).toEqual([
    { type: "pairing.status", status: "pending" },
    { type: "pairing.status", status: "authorized" },
  ])
  const exchange = (secret: string) =>
    sendToWorker("/api/auth/device/exchange", {
      body: { code, pollSecret: secret },
    })
  expect((await exchange("guess")).status).toBe(403)
  const [first, second] = await Promise.all([
    exchange(pollSecret),
    exchange(pollSecret),
  ])
  expect(
    [first.status, second.status].toSorted((left, right) => left - right)
  ).toEqual([200, 403])
  const { results } = await env.DB.prepare(
    "SELECT device_name FROM sessions WHERE user_id = ?1 ORDER BY device_name"
  )
    .bind(userId)
    .all()
  expect(results).toEqual([
    { device_name: "Living room TV" },
    { device_name: "Test device" },
  ])
})

it("closes a pairing socket that does not know the secret", async () => {
  const created = await sendToWorker("/api/auth/device/code", {
    body: { deviceName: "TV" },
  })
  const { code } = await created.json<{ code: string }>()
  const opened = await sendToWorker(`/api/auth/device/socket?code=${code}`, {
    headers: { Upgrade: "websocket" },
  })
  if (!opened.webSocket) {
    throw new Error("The pairing socket did not open")
  }
  const stranger = listen(opened.webSocket, (value) => value)
  stranger.send({ pollSecret: "guess" })
  expect(await stranger.closed()).toBe(1008)
  expect(stranger.received).toEqual([])
})

it("signs out one device and leaves the others signed in", async () => {
  const { userId, cookie, sessionId } = await signIn()
  const other = await createSession(userId)
  const listed = await sendToWorker("/api/settings/security/sessions", {
    cookie,
  })
  expect(
    (await listed.json<Array<{ id: string; isCurrent: boolean }>>()).find(
      ({ isCurrent }) => isCurrent
    )?.id
  ).toBe(sessionId)
  const signOut = await sendToWorker("/api/auth/session", {
    method: "DELETE",
    cookie: other.cookie,
  })
  expect(
    signOut.headers.getSetCookie().every((value) => value.includes("Max-Age=0"))
  ).toBe(true)
  const [signedOut, signedIn] = await Promise.all(
    [other.cookie, cookie].map((value) =>
      sendToWorker("/api/data/links", { cookie: value })
    )
  )
  expect([signedOut?.status, signedIn?.status]).toEqual([401, 200])
})

it("blocks other websites from changing or watching an account", async () => {
  const { cookie } = await signIn()
  const crossSite = {
    Origin: "https://evil.example",
    "Sec-Fetch-Site": "cross-site",
  }
  const responses = await Promise.all([
    sendToWorker("/api/data/links/clear", {
      cookie,
      body: { operationId: "clear-1" },
      headers: crossSite,
    }),
    sendToWorker("/api/realtime?receiverId=r1", {
      cookie,
      headers: { ...crossSite, Upgrade: "websocket" },
    }),
    sendToWorker("/api/settings/security/account", {
      method: "DELETE",
      cookie,
      headers: crossSite,
    }),
  ])
  expect(responses.map(({ status }) => status)).toEqual([403, 403, 403])
})

it("saves a share only when the phone itself sent it", async () => {
  const { cookie } = await signIn()
  const url = "https://films.example/film"
  const share = (
    fetchSite: string,
    value?: string,
    origin?: string,
    sharedUrl = url
  ) =>
    exports.default.fetch(
      new Request(`${ORIGIN}/api/share`, {
        method: "POST",
        redirect: "manual",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Sec-Fetch-Site": fetchSite,
          ...(origin && { Origin: origin }),
          ...(value && { Cookie: value }),
        },
        body: new URLSearchParams({ text: `Watch ${sharedUrl}.` }),
      })
    )
  const count = async () => {
    const response = await sendToWorker("/api/data/links", { cookie })
    return (await response.json<{ links: Array<object> }>()).links.length
  }
  const oversized = await exports.default.fetch(
    new Request(`${ORIGIN}/api/share`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Sec-Fetch-Site": "none",
      },
      body: "text=" + "a".repeat(16 * 1024),
    })
  )
  expect(oversized.status).toBe(413)
  const foreign = await share("cross-site", cookie, "https://other.example")
  expect(foreign.headers.get("Location")).toBe(
    `/save#share=${encodeURIComponent(url)}`
  )
  const mismatchedOrigin = await share(
    "same-origin",
    cookie,
    "https://other.example"
  )
  expect(mismatchedOrigin.headers.get("Location")).toBe(
    `/save#share=${encodeURIComponent(url)}`
  )
  const signedOut = await share("none")
  expect(signedOut.headers.get("Location")).toBe(
    `/auth/log-in#share=${encodeURIComponent(url)}`
  )
  expect(await count()).toBe(0)
  const saved = await share("none", cookie)
  expect(saved.status).toBe(303)
  expect(saved.headers.get("Location")).toMatch(/^\/save\?saved=.+/)
  expect(await count()).toBe(1)
  const webapkSaved = await share(
    "same-origin",
    cookie,
    ORIGIN,
    "https://films.example/second-film"
  )
  expect(webapkSaved.status).toBe(303)
  expect(webapkSaved.headers.get("Location")).toMatch(/^\/save\?saved=.+/)
  expect(await count()).toBe(2)
  await sendToWorker("/api/auth/session", { method: "DELETE", cookie })
  const revoked = await share("none", cookie)
  expect(revoked.status).toBe(303)
  expect(revoked.headers.get("Location")).toBe(
    `/auth/log-in#share=${encodeURIComponent(url)}`
  )
  expect(revoked.headers.get("Set-Cookie")).toContain("Max-Age=0")
})

it("clears a session when its hydrated account disappears from D1", async () => {
  const { userId, cookie } = await signIn()
  await exports.UserRealtimeRoom.getByName(userId).ensureHydrated(userId)
  await env.DB.prepare("DELETE FROM users WHERE id = ?1").bind(userId).run()
  const status = await sendToWorker("/api/auth/session/status", { cookie })
  expect(await status.json()).toEqual({ status: "unauthenticated" })
  expect(status.headers.get("Set-Cookie")).toContain("Max-Age=0")
})

it("limits request size and sign-in attempts", async () => {
  const { cookie } = await signIn()
  const large = await sendToWorker("/api/data/links/create-or-update", {
    cookie,
    body: {
      ...saveBody("https://films.example/a"),
      title: "x".repeat(LIBRARY_LIMIT_BYTES + 2 ** 20),
    },
  })
  expect(large.status).toBe(413)
  const attempts = await Promise.all(
    Array.from({ length: 6 }, () =>
      sendToWorker("/api/auth/sign-in/google", {
        headers: { "CF-Connecting-IP": "203.0.113.9" },
      })
    )
  )
  const limited = attempts.filter(({ status }) => status === 429)
  expect(limited).toHaveLength(1)
  expect(limited[0]?.headers.get("Retry-After")).toBe("60")
})

it("deletes every trace of an account after its email is confirmed", async () => {
  const { userId, cookie } = await signIn()
  await sendToWorker("/api/data/links/create-or-update", {
    cookie,
    body: saveBody("https://films.example/a"),
  })
  await insertRow("usage_counters", {
    owner_key: `user:${userId}`,
    metric_id: "daily",
    period_key: "2026-12-26",
    epoch: 0,
    used: 1,
  })
  const remove = (confirmEmail: string) =>
    sendToWorker("/api/settings/security/account", {
      method: "DELETE",
      cookie,
      body: { confirmEmail },
    })
  expect((await remove("someone@example.com")).status).toBe(400)
  expect((await remove(`${userId}@EXAMPLE.com`)).status).toBe(200)
  const { results: tables } = await env.DB.prepare(
    "SELECT name FROM pragma_table_list WHERE type = 'table' AND name NOT LIKE 'sqlite%' AND name NOT GLOB '_cf*'"
  ).all<{ name: string }>()
  const left = await Promise.all(
    tables.map(async ({ name }) => {
      const { results } = await env.DB.prepare(`SELECT * FROM ${name}`).all()
      return JSON.stringify(results).includes(userId) ? [name] : []
    })
  )
  expect(left.flat()).toEqual([])
  expect((await sendToWorker("/api/data/links", { cookie })).status).toBe(401)
})

it("never scans a whole D1 table", async () => {
  const statements = new Set<string>()
  const database = Object.getPrototypeOf(env.DB) as D1Database
  const { prepare } = database
  vi.spyOn(database, "prepare").mockImplementation(function record(
    this: D1Database,
    sql: string
  ) {
    statements.add(sql)
    return prepare.call(this, sql)
  })
  const { userId, cookie } = await signIn()
  const other = await createSession(userId)
  await (
    await signInWithGoogle({ sub: userId, email: "a@example.com" })
  ).finish()
  vi.unstubAllGlobals()
  await sendToWorker("/api/data/links", { cookie })
  await sendToWorker("/api/realtime?receiverId=r1", {
    cookie,
    headers: { Upgrade: "websocket" },
  })
  await sendToWorker("/api/auth/session/status", { cookie })
  await sendToWorker("/api/settings/security/sessions", { cookie })
  await sendToWorker("/api/settings/security/sessions", {
    method: "DELETE",
    cookie,
  })
  await insertRow("custom_server_refresh_index", {
    server_id: `gone-${userId}`,
    user_id: userId,
    next_refresh_at: 1,
  })
  const now = Date.now()
  await Promise.all(
    ["9 * * * *", "41 3 * * *"].map((cron) =>
      runScheduled(
        { cron, scheduledTime: now + DAY_MS / 2 },
        env,
        exports.UserRealtimeRoom
      )
    )
  )
  await sendToWorker("/api/settings/security/account", {
    method: "DELETE",
    cookie,
    body: { confirmEmail: `${userId}@example.com` },
  })
  expect(other.sessionId).not.toBe("")
  const queries = [...statements].filter(
    (sql) => !/^\s*INSERT/i.test(sql) && !sql.includes("sqlite_master")
  )
  expect(queries.length).toBeGreaterThan(15)
  const plans = await Promise.all(
    queries.map(async (sql) => {
      const parameters = new Set(sql.match(/\?\d+/g))
      const { results } = await env.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`)
        .bind(...Array.from(parameters, () => 1))
        .all<{ detail: string }>()
      return results
        .filter(({ detail }) => /^SCAN (?!CONSTANT)/.test(detail))
        .map(({ detail }) => `${detail}: ${sql}`)
    })
  )
  expect(plans.flat()).toEqual([])
})
