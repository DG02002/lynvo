import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { parseEnv } from "node:util"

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
import {
  createDocsLinkFixtures,
  linkMetadata,
  playableUrl,
} from "./seed-fixtures.ts"
import {
  PRIMARY_SEED_PLUGIN_SERVER,
  SEED_PLUGIN_SERVERS,
} from "./seed-plugin-servers.ts"

const DAY_MS = 24 * 60 * 60 * 1000
const REQUEST_TIMEOUT_MS = 30_000
const DEFAULT_PLUGIN_SERVER_KEY = "dev-local-api-key"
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
    throw new Error("Start the app with `pnpm dev --no-auth` before seeding.")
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

const readPluginServerKey = async (): Promise<string> => {
  const file = await readFile(
    new URL("../../lynvo-plugin-server/.dev.vars", import.meta.url),
    "utf8"
  ).catch(() => "")
  return parseEnv(file).PLUGIN_SERVER_AUTH_KEY || DEFAULT_PLUGIN_SERVER_KEY
}

const listPluginServers = async (api: SeedApi) =>
  await api.request({
    path: "/api/plugin-servers",
    schema: pluginServersSchema,
  })

const originOf = (url: string): string => new URL(url).origin

const seedPluginServer = async (
  api: SeedApi,
  fixture: (typeof SEED_PLUGIN_SERVERS)[number]
): Promise<string> => {
  const find = async () => {
    const servers = await listPluginServers(api)
    return servers.find(
      (server) => originOf(server.baseUrl) === originOf(fixture.url)
    )
  }
  const existing = await find()
  await (existing
    ? api.post(`/api/plugin-servers/${encodeURIComponent(existing.id)}/refresh`)
    : api.post("/api/plugin-servers", {
        baseUrl: fixture.url,
        apiKey: await readPluginServerKey(),
      }))
  const server = await find()
  if (server?.verificationStatus !== "verified") {
    throw new Error(`The Plugin Server at ${fixture.url} was not verified.`)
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
  return server.id
}

const seedSettings = async (api: SeedApi): Promise<string> => {
  const domains = await api.request({
    path: "/api/plugin-domains",
    schema: identifiedSchema,
  })
  await Array.fromAsync(domains, async ({ id }) => {
    await api.remove(`/api/plugin-domains/${encodeURIComponent(id)}`)
  })

  const seededOrigins = new Set(
    SEED_PLUGIN_SERVERS.map(({ url }) => originOf(url))
  )
  await Array.fromAsync(await listPluginServers(api), async (server) => {
    if (!seededOrigins.has(originOf(server.baseUrl))) {
      await api.remove(`/api/plugin-servers/${encodeURIComponent(server.id)}`)
    }
  })
  const pluginServerIds = await Array.fromAsync(
    SEED_PLUGIN_SERVERS,
    async (fixture) => await seedPluginServer(api, fixture)
  )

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
  return pluginServerIds[
    SEED_PLUGIN_SERVERS.indexOf(PRIMARY_SEED_PLUGIN_SERVER)
  ]
}

const seedLinks = async (
  api: SeedApi,
  pluginServerId: string
): Promise<number> => {
  const seedTime = Date.now()
  const fixtures = createDocsLinkFixtures(seedTime)
  const expectedUrls = new Set(fixtures.map(({ url }) => url))
  const { links } = await api.request({
    path: "/api/data/links",
    schema: linksSchema,
  })
  await Array.fromAsync(links, async ({ id, url }) => {
    if (!expectedUrls.has(url)) {
      await api.post("/api/data/links/delete", {
        operationId: randomUUID(),
        id,
      })
    }
  })
  await Array.fromAsync(fixtures, async (fixture) => {
    const { id } = await api.request({
      method: "POST",
      path: "/api/data/links/create-or-update",
      body: {
        operationId: randomUUID(),
        url: fixture.url,
        title: fixture.title,
        meta: linkMetadata(fixture, pluginServerId, seedTime),
        seedFixture: {
          createdAt: seedTime - fixture.daysAgo * DAY_MS,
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
  if (process.argv.length !== 3 || process.argv[2] !== "docs") {
    throw new Error("Usage: pnpm --filter @lynvo/app seed docs")
  }
  const origin = readLocalAppOrigin()
  const api = await createApi(origin)
  const links = await seedLinks(api, await seedSettings(api))
  const sessions = await seedSessions(api)
  process.stdout.write(
    `Seeded ${links} Saved links and ${sessions} active sessions at ${origin.origin}.\n`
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
