import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test"
import { env, exports } from "cloudflare:workers"
import { expect, it } from "vitest"
import type { PlayerPreferences } from "~shared/player-preferences"

import { readAccountFromD1, storeAccountCopy } from "../workers/account-schema"
import { runScheduled } from "../workers/cron"
import {
  pluginDomainScope,
  pluginServerScope,
  proxyProviderScope,
  savedLinkScope,
  seal,
  unseal,
} from "../workers/crypto"
import type { SealedSecret } from "../workers/crypto"
import {
  connect,
  createUser,
  DAY_MS,
  EMPTY_META,
  HOUR_MS,
  insertRow,
  openRoom,
  saveBody,
} from "./support/account"

const KEY = env.PLUGIN_CREDENTIAL_ENCRYPTION_KEY

const insertLink = (userId: string, id: string, expiresAt: number) =>
  insertRow("links", {
    id,
    user_id: userId,
    url: `https://files.example/${id}.mkv`,
    meta_json: EMPTY_META,
    created_at: Date.now() - DAY_MS,
    updated_at: Date.now(),
    expires_at: expiresAt,
  })

const tableNames = (userId: string) =>
  runInDurableObject(
    exports.UserRealtimeRoom.getByName(userId),
    (_instance, state) =>
      state.storage.sql
        .exec<{ name: string }>(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT GLOB '_cf*' AND name NOT LIKE 'sqlite%'"
        )
        .toArray()
        .map(({ name }) => name)
  )

it("copies an account from D1 once and keeps every encrypted credential readable", async () => {
  const userId = await createUser(undefined, {
    data_version: 41,
    storage_retention_days: 7,
    range_supported_player_id: "vlc",
  })
  const linkUrl = "https://files.example/secret.mkv"
  const domain = {
    userId,
    pluginServerId: `server-${userId}`,
    pluginId: "index",
    domain: "files.example",
  }
  const [apiKey, domainSecret, proxyToken, linkSecret] = await Promise.all([
    seal(KEY, pluginServerScope(userId, domain.pluginServerId), "api-key"),
    seal(KEY, pluginDomainScope(domain), "domain-password"),
    seal(KEY, proxyProviderScope(userId, "legacy-server"), "proxy-token"),
    seal(KEY, savedLinkScope(userId, linkUrl), "link-password"),
  ])
  const now = Date.now()
  await insertRow("user_plugin_servers", {
    id: domain.pluginServerId,
    user_id: userId,
    base_url: "https://plugins.example",
    normalized_base_url: "https://plugins.example",
    api_key_ciphertext: apiKey.ciphertext,
    api_key_nonce: apiKey.nonce,
    api_key_version: 1,
    credential_status: "ready",
    manifest: "{}",
    enabled: 1,
    priority: 0,
    verification_status: "verified",
    created_at: now,
    updated_at: now,
  })
  await insertRow("user_plugin_domains", {
    id: `domain-${userId}`,
    user_id: userId,
    plugin_server_id: domain.pluginServerId,
    domain: domain.domain,
    plugin_id: domain.pluginId,
  })
  await insertRow("user_plugin_credentials", {
    id: `credential-${userId}`,
    user_id: userId,
    plugin_domain_id: `domain-${userId}`,
    plugin_server_id: domain.pluginServerId,
    plugin_id: domain.pluginId,
    domain: domain.domain,
    ciphertext: domainSecret.ciphertext,
    nonce: domainSecret.nonce,
    algorithm: "AES-256-GCM",
    key_version: 1,
    created_at: now,
    updated_at: now,
  })
  await insertRow("user_proxy_providers", {
    user_id: userId,
    provider: "scrape-do",
    legacy_plugin_server_id: "legacy-server",
    token_ciphertext: proxyToken.ciphertext,
    token_nonce: proxyToken.nonce,
    token_version: 1,
    balance_remaining: 900,
    balance_limit: 1000,
    balance_checked_at: now,
    created_at: now,
    updated_at: now,
  })
  await insertRow("links", {
    id: `link-${userId}`,
    user_id: userId,
    url: linkUrl,
    meta_json: EMPTY_META,
    created_at: now,
    updated_at: now,
    expires_at: now + DAY_MS,
  })
  await insertRow("saved_link_extraction_credentials", {
    link_id: `link-${userId}`,
    user_id: userId,
    target_url: linkUrl,
    ciphertext: linkSecret.ciphertext,
    nonce: linkSecret.nonce,
    algorithm: "AES-256-GCM",
    key_version: 1,
    created_at: now,
    updated_at: now,
  })

  const { stub, send } = openRoom(userId)
  expect(
    await Promise.all([
      stub.ensureHydrated(userId),
      stub.ensureHydrated(userId),
      stub.ensureHydrated(userId),
    ])
  ).toEqual(["ready", "ready", "ready"])

  const links = await send("/api/data/links")
  expect(links.headers.get("X-Lynvo-Data-Version")).toBe("42")
  expect(await links.json()).toMatchObject({ links: [{ url: linkUrl }] })
  expect(await (await send("/api/settings/player")).json()).toEqual({
    rangeSupportedPlayerId: "vlc",
  })
  expect(await (await send("/api/data/storage-settings")).json()).toMatchObject(
    { retentionDays: 7, savedLinkCount: 1 }
  )

  const sealed = await runInDurableObject(stub, (_instance, state) => {
    const read = (sql: string): SealedSecret => {
      const row = state.storage.sql
        .exec<{ ciphertext: string; nonce: string }>(sql)
        .one()
      return { ...row, keyVersion: 1 }
    }
    return {
      apiKey: read(
        "SELECT api_key_ciphertext AS ciphertext, api_key_nonce AS nonce FROM plugin_servers"
      ),
      domain: read(
        "SELECT cred_ciphertext AS ciphertext, cred_nonce AS nonce FROM plugin_domains"
      ),
      proxy: read(
        "SELECT token_ciphertext AS ciphertext, token_nonce AS nonce FROM proxy_providers"
      ),
      link: read(
        "SELECT cred_ciphertext AS ciphertext, cred_nonce AS nonce FROM links"
      ),
    }
  })
  expect(
    await Promise.all([
      unseal(
        KEY,
        pluginServerScope(userId, domain.pluginServerId),
        sealed.apiKey
      ),
      unseal(KEY, pluginDomainScope(domain), sealed.domain),
      unseal(KEY, proxyProviderScope(userId, "legacy-server"), sealed.proxy),
      unseal(KEY, savedLinkScope(userId, linkUrl), sealed.link),
    ])
  ).toEqual(["api-key", "domain-password", "proxy-token", "link-password"])
})

it("sends each change to every open tab and lets a returning tab catch up", async () => {
  const userId = await createUser()
  const { send } = openRoom(userId)
  const [phone, laptop] = await Promise.all([
    connect(userId, { receiverId: "phone" }),
    connect(userId, { receiverId: "laptop" }),
  ])
  await send(
    "/api/data/links/create-or-update",
    saveBody("https://files.example/a.mkv")
  )
  const [first, second] = await Promise.all(
    [phone, laptop].map((tab) =>
      tab.find((message) => message.type === "sync.delta")
    )
  )
  phone.send({ type: "sync.resync", sinceVersion: 2 })
  expect(
    await phone.find((message) => message.type === "sync.state")
  ).toMatchObject({
    sync: {
      kind: "delta",
      fromVersion: 2,
      version: 3,
      ops: [{ kind: "links" }],
    },
  })
  expect(first).toEqual(second)
  expect(first).toMatchObject({
    fromVersion: 2,
    version: 3,
    op: { kind: "links", upsert: [{ url: "https://files.example/a.mkv" }] },
  })
  const returning = await connect(userId, {
    receiverId: "tv",
    sinceVersion: 2,
  })
  expect(returning.hello.sync).toMatchObject({ kind: "delta", version: 3 })
  const current = await connect(userId, { receiverId: "tv", sinceVersion: 3 })
  expect(current.hello.sync).toEqual({ kind: "up_to_date", version: 3 })
  const ahead = await connect(userId, { receiverId: "tv", sinceVersion: 99 })
  expect(ahead.hello.sync).toMatchObject({ ops: [{ kind: "resync" }] })
})

it("keeps the other player when one player changes", async () => {
  const userId = await createUser()
  const { send } = openRoom(userId)
  const change = async (preferences: PlayerPreferences) =>
    await send("/api/settings/player", preferences, "PATCH")
  await change({ rangeUnsupportedPlayerId: "mpv" })
  await change({ autoPickServer: true })
  const response = await change({ rangeSupportedPlayerId: "vlc" })
  expect(await response.json()).toEqual({
    success: true,
    dataVersion: expect.any(Number),
  })
  expect(await (await send("/api/settings/player")).json()).toEqual({
    rangeSupportedPlayerId: "vlc",
    rangeUnsupportedPlayerId: "mpv",
    autoPickServer: true,
  })
  await change({ autoPickServer: false, videoQualities: ["1080p"] })
  expect(await (await send("/api/settings/player")).json()).toMatchObject({
    autoPickServer: false,
    videoQualities: ["1080p"],
  })
  await change({ videoQualities: [] })
  expect(await (await send("/api/settings/player")).json()).toMatchObject({
    autoPickServer: false,
    videoQualities: [],
  })
})

it("reads the old MX Player Pro choice as MX Player", async () => {
  const userId = await createUser()
  const { send } = openRoom(userId)
  await send(
    "/api/settings/player",
    { rangeSupportedPlayerId: "mx-pro" },
    "PATCH"
  )
  expect(await (await send("/api/settings/player")).json()).toEqual({
    rangeSupportedPlayerId: "mx",
  })
})

it("answers a repeated save with the first result", async () => {
  const userId = await createUser()
  const { send } = openRoom(userId)
  const body = saveBody("https://files.example/once.mkv", "operation-1")
  const answers = await Promise.all(
    [1, 2, 3].map(async () => {
      const response = await send("/api/data/links/create-or-update", body)
      return await response.json<{ id: string; replayed: boolean }>()
    })
  )
  expect(new Set(answers.map(({ id }) => id)).size).toBe(1)
  expect(answers.filter(({ replayed }) => !replayed)).toHaveLength(1)
})

it("rejects malformed link details as a bad request", async () => {
  const userId = await createUser()
  const { send } = openRoom(userId)
  const responses = await Promise.all(
    ["{", "{}", '{"schemaVersion":1}'].map((meta) =>
      send("/api/data/links/create-or-update", {
        ...saveBody("https://files.example/a.mkv"),
        meta,
      })
    )
  )
  expect(responses.map(({ status }) => status)).toEqual([400, 400, 400])
})

it("rejects links that are not web addresses", async () => {
  const userId = await createUser()
  const { send } = openRoom(userId)
  const responses = await Promise.all(
    ["javascript:alert(1)", "file:///etc/passwd", "not a url"].map((url) =>
      send("/api/data/links/create-or-update", saveBody(url))
    )
  )
  expect(responses.map(({ status }) => status)).toEqual([400, 400, 400])
})

it("wakes exactly when the next link expires and deletes it", async () => {
  const userId = await createUser()
  const soon = Date.now() + HOUR_MS
  await insertLink(userId, `soon-${userId}`, soon)
  await insertLink(userId, `later-${userId}`, soon + DAY_MS)
  const { stub, send } = openRoom(userId)
  await stub.ensureHydrated(userId)
  expect(
    await runInDurableObject(stub, async (_instance, state) => {
      const alarm = await state.storage.getAlarm()
      state.storage.sql.exec(
        "UPDATE links SET expires_at = 1 WHERE expires_at = ?",
        soon
      )
      return alarm
    })
  ).toBe(soon)
  expect(await runDurableObjectAlarm(stub)).toBe(true)
  expect(await (await send("/api/data/links")).json()).toMatchObject({
    links: [{ id: `later-${userId}` }],
  })
  expect(
    await runInDurableObject(
      stub,
      async (_instance, state) => await state.storage.getAlarm()
    )
  ).toBe(soon + DAY_MS)
})

it("records a previously copied account in D1 without copying it again", async () => {
  const userId = await createUser()
  const copy = await readAccountFromD1(env.DB, userId)
  if (!copy) {
    throw new Error("Missing account")
  }
  const { stub, send } = openRoom(userId)
  await runInDurableObject(stub, (_instance, state) => {
    storeAccountCopy(state.storage, copy, { userId, now: Date.now() })
  })
  await insertLink(userId, `late-${userId}`, Date.now() + DAY_MS)
  await stub.ensureHydrated(userId)
  expect(
    await env.DB.prepare("SELECT do_migrated_at FROM users WHERE id = ?1")
      .bind(userId)
      .first("do_migrated_at")
  ).toBeTypeOf("number")
  expect(await (await send("/api/data/links")).json()).toMatchObject({
    links: [],
  })
})

it("moves accounts that never sign in during the hourly run", async () => {
  const userId = await createUser()
  await insertLink(userId, `expired-${userId}`, 1)
  await runScheduled(
    { cron: "9 * * * *", scheduledTime: Date.now() },
    env,
    exports.UserRealtimeRoom
  )
  const user = await env.DB.prepare(
    "SELECT do_migrated_at FROM users WHERE id = ?1"
  )
    .bind(userId)
    .first<{ do_migrated_at: number | null }>()
  expect(user?.do_migrated_at).toBeTypeOf("number")
  const stub = exports.UserRealtimeRoom.getByName(userId)
  await runDurableObjectAlarm(stub)
  expect(
    await runInDurableObject(stub, (_instance, state) =>
      state.storage.sql.exec("SELECT id FROM links").toArray()
    )
  ).toEqual([])
})

it("erases an account, retries a failed erasure, and never rebuilds it", async () => {
  const userId = await createUser()
  await insertRow("usage_counters", {
    owner_key: `user:${userId}`,
    metric_id: "daily",
    period_key: "2026-12-26",
    epoch: 0,
    used: 3,
  })
  const { stub, send } = openRoom(userId)
  await send(
    "/api/data/links/create-or-update",
    saveBody("https://files.example/a.mkv")
  )
  const tab = await connect(userId)
  await env.DB.batch([
    env.DB.prepare("INSERT INTO pending_erasures VALUES (?1, ?2)").bind(
      userId,
      Date.now()
    ),
    env.DB.prepare("DELETE FROM users WHERE id = ?1").bind(userId),
  ])
  await runScheduled(
    { cron: "9 * * * *", scheduledTime: Date.now() },
    env,
    exports.UserRealtimeRoom
  )
  expect(await tab.closed()).toBe(4401)
  expect(
    await env.DB.prepare("SELECT * FROM pending_erasures WHERE user_id = ?1")
      .bind(userId)
      .first()
  ).toBeNull()
  const responses = await Promise.all([1, 2].map(() => send("/api/data/links")))
  expect(responses.map(({ status }) => status)).toEqual([401, 401])
  expect(await stub.ensureHydrated(userId)).toBe("account_gone")
  expect(await tableNames(userId)).toEqual([])
})
