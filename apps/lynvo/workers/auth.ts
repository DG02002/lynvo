import {
  flag,
  nonempty,
  numeric,
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

import {
  getCookieValue,
  normalizeReturnTo,
  SIGNED_IN_COOKIE_NAME,
} from "~/lib/auth-cookie"
import { getBrowserDeviceName } from "~/lib/device-name"

import { fromBase64Url, randomId, signingKey, toBase64Url } from "./crypto"

const SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000
const SECURE_COOKIE = "__Host-session"
const LOCAL_COOKIE = "session"
const STATE_COOKIE = "lynvo_oauth_state"
const STATE_TTL_MS = 10 * 60 * 1000
const TOKEN_TIMEOUT_MS = 10_000
const DEVICE_NAME_LIMIT = 80

const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
const GOOGLE_ISSUERS = new Set([
  "https://accounts.google.com",
  "accounts.google.com",
])

const DEVELOPMENT_USER_ID = "lynvo-development-user"
const DEVELOPMENT_SESSION_ID = "lynvo-development-session"

export interface SessionToken {
  readonly sessionId: string
  readonly userId: string
  readonly expiresAt: number
}

export const isDevelopmentAuthEnabled = (
  env: Pick<Env, "ENVIRONMENT" | "LYNVO_NO_AUTH">
): boolean =>
  import.meta.env.DEV &&
  env.ENVIRONMENT === "development" &&
  env.LYNVO_NO_AUTH === "true"

const isLocalHttp = (request: Request): boolean =>
  import.meta.env.DEV && new URL(request.url).protocol === "http:"

const sessionCookie = (
  request: Request,
  value: string,
  maxAgeSeconds: number
): string =>
  [
    `${isLocalHttp(request) ? LOCAL_COOKIE : SECURE_COOKIE}=${value}`,
    "HttpOnly",
    ...(isLocalHttp(request) ? [] : ["Secure"]),
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
  ].join("; ")

export const clearedSessionCookies = (
  request: Request
): ReadonlyArray<string> => [
  sessionCookie(request, "", 0),
  signedInHintCookie(request, 0),
]

export const signedInHintCookie = (
  request: Request,
  maxAgeSeconds = SESSION_TTL_MS / 1000
): string =>
  [
    `${SIGNED_IN_COOKIE_NAME}=1`,
    ...(isLocalHttp(request) ? [] : ["Secure"]),
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
  ].join("; ")

export const signSession = async (
  env: Pick<Env, "SESSION_SIGNING_KEY">,
  token: SessionToken
): Promise<string> => {
  const payload = `${token.sessionId}.${token.userId}.${token.expiresAt}`
  const signature = await crypto.subtle.sign(
    "HMAC",
    await signingKey(env.SESSION_SIGNING_KEY),
    new TextEncoder().encode(payload)
  )
  return `${payload}.${toBase64Url(new Uint8Array(signature))}`
}

export const createSessionCookie = async (
  request: Request,
  env: Pick<Env, "SESSION_SIGNING_KEY">,
  token: SessionToken
): Promise<string> =>
  sessionCookie(
    request,
    await signSession(env, token),
    Math.max(0, Math.floor((token.expiresAt - Date.now()) / 1000))
  )

const verifySessionValue = async (
  env: Pick<Env, "SESSION_SIGNING_KEY">,
  value: string,
  now: number
): Promise<SessionToken | null> => {
  const [sessionId, userId, expiry, signature, ...rest] = value.split(".")
  const expiresAt = Number(expiry)
  if (
    !sessionId ||
    !userId ||
    !signature ||
    rest.length > 0 ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= now
  ) {
    return null
  }
  let signatureBytes: Uint8Array<ArrayBuffer>
  try {
    signatureBytes = fromBase64Url(signature)
  } catch {
    return null
  }
  const isValid = await crypto.subtle.verify(
    "HMAC",
    await signingKey(env.SESSION_SIGNING_KEY),
    signatureBytes,
    new TextEncoder().encode(`${sessionId}.${userId}.${expiry}`)
  )
  return isValid ? { sessionId, userId, expiresAt } : null
}

const createDevelopmentSession = async (env: Env): Promise<SessionToken> => {
  const now = Date.now()
  const expiresAt = now + SESSION_TTL_MS
  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO users (id, google_subject, email, display_name, data_version, created_at)
       VALUES (?1, 'lynvo-development-subject', 'dev@localhost', 'Local development user', 1, ?2)`
    ).bind(DEVELOPMENT_USER_ID, now),
    insertSession(env.DB, {
      sessionId: DEVELOPMENT_SESSION_ID,
      userId: DEVELOPMENT_USER_ID,
      expiresAt,
      now,
      userAgent: "lynvo-dev-no-auth",
      deviceName: "Development browser",
    }),
  ])
  return {
    sessionId: DEVELOPMENT_SESSION_ID,
    userId: DEVELOPMENT_USER_ID,
    expiresAt,
  }
}

let developmentSession: Promise<SessionToken> | undefined

const resetDevelopmentSession = (): void => {
  developmentSession = undefined
}

export const readSession = async (
  request: Request,
  env: Env
): Promise<SessionToken | null> => {
  if (import.meta.env.DEV && isDevelopmentAuthEnabled(env)) {
    developmentSession ??= createDevelopmentSession(env)
    developmentSession.catch(resetDevelopmentSession)
    return await developmentSession
  }
  const value =
    getCookieValue(request, SECURE_COOKIE) ??
    (isLocalHttp(request) ? getCookieValue(request, LOCAL_COOKIE) : undefined)
  return value ? await verifySessionValue(env, value, Date.now()) : null
}

interface NewSession {
  readonly sessionId: string
  readonly userId: string
  readonly expiresAt: number
  readonly now: number
  readonly userAgent: string | null
  readonly deviceName: string
}

const insertSession = (
  database: D1Database,
  session: NewSession
): D1PreparedStatement =>
  database
    .prepare(
      `INSERT OR IGNORE INTO sessions (id, user_id, created_at, last_seen_at, expires_at, user_agent, device_name)
       VALUES (?1, ?2, ?3, ?3, ?4, ?5, ?6)`
    )
    .bind(
      session.sessionId,
      session.userId,
      session.now,
      session.expiresAt,
      session.userAgent,
      session.deviceName.slice(0, DEVICE_NAME_LIMIT)
    )

export const startSession = async (
  request: Request,
  env: Env,
  input: {
    readonly userId: string
    readonly sessionId?: string
    readonly deviceName?: string
  }
): Promise<{
  readonly token: SessionToken
  readonly cookies: ReadonlyArray<string>
}> => {
  const now = Date.now()
  const userAgent = request.headers.get("User-Agent")
  const token = {
    sessionId: input.sessionId ?? randomId(),
    userId: input.userId,
    expiresAt: now + SESSION_TTL_MS,
  }
  await insertSession(env.DB, {
    ...token,
    now,
    userAgent,
    deviceName: input.deviceName ?? getBrowserDeviceName(userAgent ?? "", null),
  }).run()
  return {
    token,
    cookies: [
      await createSessionCookie(request, env, token),
      signedInHintCookie(request),
    ],
  }
}

const stateSchema = struct({
  state: nonempty,
  codeVerifier: nonempty,
  returnTo: text,
  expiresAt: numeric,
})

const tokenResponseSchema = struct({ id_token: nonempty })

const idTokenSchema = struct({
  iss: text,
  aud: text,
  exp: numeric,
  sub: nonempty,
  email: nonempty,
  email_verified: optional(flag),
  name: optional(text),
  picture: optional(text),
})

const stateKey = async (secret: string): Promise<CryptoKey> =>
  await crypto.subtle.importKey(
    "raw",
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret)),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"]
  )

const encryptState = async (
  payload: typeof stateSchema.Type,
  secret: string
): Promise<string> => {
  const nonce = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce },
    await stateKey(secret),
    new TextEncoder().encode(JSON.stringify(payload))
  )
  return `${toBase64Url(nonce)}.${toBase64Url(new Uint8Array(ciphertext))}`
}

const decryptState = async (value: string, secret: string) => {
  const [nonce = "", ciphertext = ""] = value.split(".")
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64Url(nonce) },
      await stateKey(secret),
      fromBase64Url(ciphertext)
    )
    const decoded = stateSchema.decode(
      JSON.parse(new TextDecoder().decode(plaintext))
    )
    return decoded.ok ? decoded.success : null
  } catch {
    return null
  }
}

const stateCookie = (
  request: Request,
  value: string,
  maxAgeSeconds: number
): string =>
  [
    `${STATE_COOKIE}=${value}`,
    "HttpOnly",
    ...(isLocalHttp(request) ? [] : ["Secure"]),
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
  ].join("; ")

const redirect = (
  location: string,
  cookies: ReadonlyArray<string> = []
): Response => {
  const headers = new Headers({ Location: location })
  for (const cookie of cookies) {
    headers.append("Set-Cookie", cookie)
  }
  return new Response(null, { status: 302, headers })
}

const callbackUrl = (request: Request): string =>
  `${new URL(request.url).origin}/api/auth/callback/google`

export const startGoogleSignIn = async (
  request: Request,
  env: Env
): Promise<Response> => {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return new Response("Google sign-in is not configured", { status: 503 })
  }
  const state = randomId(32)
  const codeVerifier = randomId(32)
  const challenge = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(codeVerifier)
  )
  const encrypted = await encryptState(
    {
      state,
      codeVerifier,
      returnTo: normalizeReturnTo(
        new URL(request.url).searchParams.get("returnTo") ?? undefined
      ),
      expiresAt: Date.now() + STATE_TTL_MS,
    },
    env.GOOGLE_CLIENT_SECRET
  )
  const url = new URL(GOOGLE_AUTHORIZE_URL)
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: callbackUrl(request),
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: toBase64Url(new Uint8Array(challenge)),
    code_challenge_method: "S256",
  }).toString()
  return redirect(url.toString(), [
    stateCookie(request, encrypted, STATE_TTL_MS / 1000),
  ])
}

const exchangeCode = async (
  request: Request,
  env: Env,
  input: { readonly code: string; readonly codeVerifier: string }
): Promise<string | null> => {
  try {
    const response = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        code: input.code,
        code_verifier: input.codeVerifier,
        grant_type: "authorization_code",
        redirect_uri: callbackUrl(request),
      }),
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    })
    const decoded = tokenResponseSchema.decode(await response.json())
    return response.ok && decoded.ok ? decoded.success.id_token : null
  } catch {
    return null
  }
}

const parseGoogleProfile = (
  idToken: string,
  clientId: string,
  now: number
): typeof idTokenSchema.Type | null => {
  try {
    const decoded = idTokenSchema.decode(
      JSON.parse(
        new TextDecoder().decode(fromBase64Url(idToken.split(".")[1] ?? ""))
      )
    )
    if (!decoded.ok) {
      return null
    }
    const claims = decoded.success
    return GOOGLE_ISSUERS.has(claims.iss) &&
      claims.aud === clientId &&
      claims.exp * 1000 > now &&
      claims.email_verified === true
      ? claims
      : null
  } catch {
    return null
  }
}

const findOrCreateUser = async (
  database: D1Database,
  profile: typeof idTokenSchema.Type
): Promise<string> => {
  const [, found] = await database.batch<{ id: string }>([
    database
      .prepare(
        `INSERT OR IGNORE INTO users (id, google_subject, email, display_name, avatar_url, data_version, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6)`
      )
      .bind(
        randomId(),
        profile.sub,
        profile.email,
        profile.name ?? null,
        profile.picture ?? null,
        Date.now()
      ),
    database
      .prepare("SELECT id FROM users WHERE google_subject = ?1")
      .bind(profile.sub),
  ])
  return found.results[0].id
}

export const finishGoogleSignIn = async (
  request: Request,
  env: Env
): Promise<Response> => {
  const params = new URL(request.url).searchParams
  const code = params.get("code")
  const clearState = stateCookie(request, "", 0)
  const signInAgain = (reason: string) =>
    redirect(`/auth/log-in?error=${encodeURIComponent(reason)}`, [clearState])
  if (params.get("error") || !code) {
    return signInAgain(params.get("error") ?? "missing_code")
  }
  const saved = await decryptState(
    getCookieValue(request, STATE_COOKIE) ?? "",
    env.GOOGLE_CLIENT_SECRET
  )
  if (
    !saved ||
    saved.state !== params.get("state") ||
    saved.expiresAt <= Date.now()
  ) {
    return signInAgain("state")
  }
  const idToken = await exchangeCode(request, env, {
    code,
    codeVerifier: saved.codeVerifier,
  })
  if (!idToken) {
    return signInAgain("exchange")
  }
  const profile = parseGoogleProfile(idToken, env.GOOGLE_CLIENT_ID, Date.now())
  if (!profile) {
    return signInAgain("invalid_token")
  }
  const userId = await findOrCreateUser(env.DB, profile)
  const { cookies } = await startSession(request, env, { userId })
  return redirect(normalizeReturnTo(saved.returnTo), [clearState, ...cookies])
}
