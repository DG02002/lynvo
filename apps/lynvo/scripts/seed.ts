import { randomUUID } from "node:crypto"

import {
  flag,
  list,
  nonempty,
  nullable,
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import type { Decoder } from "@dg02002/lynvo-plugin-server-protocol/decoder"

import { LYNVO_PLUGIN_SERVER_ID } from "../shared/constants.ts"
import {
  DOCS_SEED_MANAGED_USAGE_OPERATION_ID_PREFIX,
  DOCS_SEED_PROXY_KEY,
} from "../shared/docs-seed-constants.ts"
import { readLocalAppOrigin } from "./local-origin.ts"
import { linkMetadata, playableUrl } from "./seed-fixtures.ts"
import type { LinkFixture } from "./seed-fixtures.ts"
import {
  SEED_PLUGIN_SERVERS,
  seedPluginServerUrl,
} from "./seed-plugin-servers.ts"
import type { SeedPluginServer } from "./seed-plugin-servers.ts"
import { createSeedFixtures, readSeedSize } from "./seed-sizes.ts"
import type { SeedSize } from "./seed-sizes.ts"

const DAY_MS = 24 * 60 * 60 * 1000
const REQUEST_TIMEOUT_MS = 30_000
const LINKS_AT_ONCE = 8
const LINKS_PER_DELETE = 50
const DEVICE_NAMES = ["Android TV", "Phone browser"]
const PLUGIN_DOMAINS = [
  {
    domain: "drive.example.invalid",
    pluginId: "bhadoo-google-drive-index",
    username: "docs-reader",
    password: "demo-library-password",
  },
  {
    domain: "onedrive.example.invalid",
    pluginId: "onedrive-index",
    password: "demo-index-password",
  },
  { domain: "index.example.invalid", pluginId: "bhadoo-google-drive-index" },
]

const statusSchema = struct({
  status: text,
  userId: optional(text),
  sessionId: optional(text),
})
const linksSchema = struct({ links: list(struct({ id: text, url: text })) })
const createdLinkSchema = struct({ id: nonempty })
const pluginServersSchema = list(
  struct({
    id: text,
    baseUrl: text,
    enabled: flag,
    verificationStatus: text,
    proxyEnabled: flag,
  })
)
const identifiedSchema = list(struct({ id: text }))
const proxySchema = struct({ hasKey: flag })
const deviceCodeSchema = struct({ code: nonempty, pollSecret: nonempty })
const sessionsSchema = list(
  struct({ id: text, deviceName: nullable(text), isCurrent: flag })
)
const errorSchema = struct({ message: optional(text) })
const anythingSchema = struct({})

interface SeedRequest<Value> {
  readonly method?: "GET" | "POST" | "DELETE"
  readonly path: string
  readonly body?: object
  readonly schema: Decoder<Value>
}

const createApi = async (origin: URL) => {
  const identity = new Headers()

  const request = async <Value>({
    method = "GET",
    path,
    body,
    schema,
  }: SeedRequest<Value>): Promise<Value> => {
    const headers = new Headers(identity)
    if (method !== "GET") {
      headers.set("Origin", origin.origin)
    }
    if (body) {
      headers.set("Content-Type", "application/json")
    }
    const response = await fetch(new URL(path, origin), {
      method,
      headers,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    const content: unknown = await response.json().catch(() => null)
    if (!response.ok) {
      const failure = errorSchema.decode(content)
      throw new Error(
        `${method} ${path} failed with ${response.status}: ${failure.ok ? failure.success.message : "no message"}`
      )
    }
    const decoded = schema.decode(content)
    if (!decoded.ok) {
      throw new Error(`${method} ${path} returned an unexpected response.`)
    }
    return decoded.success
  }

  const status = await request({
    path: "/api/auth/session/status",
    schema: statusSchema,
  })
  if (
    status.status !== "authenticated" ||
    status.userId !== "lynvo-development-user" ||
    !status.sessionId
  ) {
    throw new Error("Start the app with `pnpm dev:seed`.")
  }
  identity.set("X-Lynvo-Expected-User-Id", status.userId)
  identity.set("X-Lynvo-Expected-Session-Id", status.sessionId)

  return {
    request,
    post: async (path: string, body: object = {}) =>
      await request({ method: "POST", path, body, schema: anythingSchema }),
    remove: async (path: string) =>
      await request({ method: "DELETE", path, schema: anythingSchema }),
  }
}

type SeedApi = Awaited<ReturnType<typeof createApi>>

const listPluginServers = async (api: SeedApi) =>
  await api.request({
    path: "/api/plugin-servers",
    schema: pluginServersSchema,
  })

const originOf = (url: string): string => new URL(url).origin

const seedPluginServer = async (
  api: SeedApi,
  fixture: SeedPluginServer
): Promise<void> => {
  const url = seedPluginServerUrl(fixture)
  const find = async () => {
    const servers = await listPluginServers(api)
    return servers.find((server) => originOf(server.baseUrl) === url)
  }
  const existing = await find()
  await (existing
    ? api.post(`/api/plugin-servers/${encodeURIComponent(existing.id)}/refresh`)
    : api.post("/api/plugin-servers", { baseUrl: url, apiKey: "" }))
  const server = await find()
  if (server?.verificationStatus !== "verified") {
    throw new Error(`The Plugin Server at ${url} was not verified.`)
  }
  const serverPath = `/api/plugin-servers/${encodeURIComponent(server.id)}`
  if (server.enabled !== fixture.enabled) {
    await api.post(`${serverPath}/toggle`, { enabled: fixture.enabled })
  }
  if (server.proxyEnabled !== fixture.proxyEnabled) {
    await api.post(`${serverPath}/proxy/toggle`, {
      enabled: fixture.proxyEnabled,
    })
  }
}

const seedSettings = async (api: SeedApi): Promise<void> => {
  const domains = await api.request({
    path: "/api/plugin-domains",
    schema: identifiedSchema,
  })
  await Array.fromAsync(domains, async ({ id }) => {
    await api.remove(`/api/plugin-domains/${encodeURIComponent(id)}`)
  })

  const seededOrigins = new Set(SEED_PLUGIN_SERVERS.map(seedPluginServerUrl))
  await Array.fromAsync(await listPluginServers(api), async (server) => {
    if (!seededOrigins.has(originOf(server.baseUrl))) {
      await api.remove(`/api/plugin-servers/${encodeURIComponent(server.id)}`)
    }
  })
  await Array.fromAsync(SEED_PLUGIN_SERVERS, async (fixture) => {
    await seedPluginServer(api, fixture)
  })

  await Array.fromAsync(PLUGIN_DOMAINS, async (domain) => {
    await api.post("/api/plugin-domains", {
      ...domain,
      pluginServerId: LYNVO_PLUGIN_SERVER_ID,
    })
  })
  const proxy = await api.request({ path: "/api/proxy", schema: proxySchema })
  if (!proxy.hasKey) {
    await api.post("/api/proxy/key", { token: DOCS_SEED_PROXY_KEY })
  }
  await api.post("/api/data/usage/docs-seed", {
    operationId: `${DOCS_SEED_MANAGED_USAGE_OPERATION_ID_PREFIX}${randomUUID()}`,
    used: 1,
  })
}

const listSeedPluginServerIds = async (
  api: SeedApi
): Promise<ReadonlyMap<string, string>> => {
  const servers = await listPluginServers(api)
  return new Map(
    SEED_PLUGIN_SERVERS.flatMap((fixture) => {
      const url = seedPluginServerUrl(fixture)
      const server = servers.find(({ baseUrl }) => originOf(baseUrl) === url)
      return server ? [[fixture.id, server.id] as const] : []
    })
  )
}

const seedLink = async (
  api: SeedApi,
  fixture: LinkFixture,
  {
    seedTime,
    position,
    pluginServerIds,
  }: {
    seedTime: number
    position: number
    pluginServerIds: ReadonlyMap<string, string>
  }
): Promise<void> => {
  const { id } = await api.request({
    method: "POST",
    path: "/api/data/links/create-or-update",
    body: {
      operationId: randomUUID(),
      url: fixture.url,
      title: fixture.title,
      meta: linkMetadata(
        fixture,
        pluginServerIds.get(fixture.seedPluginServerId ?? "") ??
          LYNVO_PLUGIN_SERVER_ID,
        seedTime
      ),
      seedFixture: {
        createdAt: seedTime - fixture.daysAgo * DAY_MS - position,
        extractionFailure: fixture.failure,
      },
    },
    schema: createdLinkSchema,
  })
  await Array.fromAsync(fixture.openedPlayableSlugs ?? [], async (slug) => {
    await api.post("/api/data/links/apply-metadata-operation", {
      operationId: randomUUID(),
      id,
      operation: { kind: "markOpened", linkUrl: playableUrl(slug) },
    })
  })
}

const seedLinks = async (api: SeedApi, size: SeedSize): Promise<number> => {
  const seedTime = Date.now()
  const fixtures = createSeedFixtures(size, seedTime)
  const pluginServerIds = await listSeedPluginServerIds(api)
  const expectedUrls = new Set(fixtures.map(({ url }) => url))
  const { links } = await api.request({
    path: "/api/data/links",
    schema: linksSchema,
  })
  const staleIds = links
    .filter(({ url }) => !expectedUrls.has(url))
    .map(({ id }) => id)
  const deletions = Array.from(
    { length: Math.ceil(staleIds.length / LINKS_PER_DELETE) },
    (_, index) =>
      staleIds.slice(index * LINKS_PER_DELETE, (index + 1) * LINKS_PER_DELETE)
  )
  await Array.fromAsync(deletions, async (ids) => {
    await api.post("/api/data/links/delete-many", {
      operationId: randomUUID(),
      ids,
    })
  })
  const batches = Array.from(
    { length: Math.ceil(fixtures.length / LINKS_AT_ONCE) },
    (_, index) =>
      fixtures.slice(index * LINKS_AT_ONCE, (index + 1) * LINKS_AT_ONCE)
  )
  await Array.fromAsync(batches, async (batch, batchIndex) => {
    await Promise.all(
      batch.map((fixture, index) =>
        seedLink(api, fixture, {
          seedTime,
          position: batchIndex * LINKS_AT_ONCE + index,
          pluginServerIds,
        })
      )
    )
  })
  return fixtures.length
}

const seedSessions = async (api: SeedApi): Promise<number> => {
  const listSessions = async () =>
    await api.request({
      path: "/api/settings/security/sessions",
      schema: sessionsSchema,
    })
  const existing = await listSessions()
  await Array.fromAsync(DEVICE_NAMES, async (deviceName) => {
    if (existing.some((session) => session.deviceName === deviceName)) {
      return
    }
    const { code, pollSecret } = await api.request({
      method: "POST",
      path: "/api/auth/device/code",
      body: { deviceName },
      schema: deviceCodeSchema,
    })
    await api.post("/api/auth/device/authorize", { code })
    await api.post("/api/auth/device/exchange", { code, pollSecret })
  })
  return (await listSessions()).length
}

const run = async (): Promise<void> => {
  const size = readSeedSize(process.argv[2])
  const origin = readLocalAppOrigin()
  const api = await createApi(origin)
  await seedSettings(api)
  const links = await seedLinks(api, size)
  const sessions = await seedSessions(api)
  process.stdout.write(
    `Seeded the "${size}" size with ${links} Saved links and ${sessions} active sessions at ${origin.origin}.\n`
  )
}

try {
  await run()
} catch (error) {
  process.stderr.write(
    `Seeding failed: ${error instanceof Error ? error.message : String(error)}\n`
  )
  process.exitCode = 1
}
