import {
  choices,
  flag,
  list,
  nonempty,
  numeric,
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import type { Decoder } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import {
  enrichEvent,
  withWideEvent,
} from "@dg02002/lynvo-plugin-server-protocol/wide-event"
import { MediaArtworkRequestSchema } from "@lynvo/lynvo-plugin-server/artwork-contracts"
import { DurableObject } from "cloudflare:workers"
import { Hono } from "hono/tiny"
import {
  DeleteSavedLinksByIdsPayloadSchema,
  LINK_FILES_REQUEST_LIMIT,
} from "~shared/api-contracts"
import { LIBRARY_LIMIT_BYTES } from "~shared/constants"
import { DOCS_SEED_MANAGED_USAGE_OPERATION_ID_PREFIX } from "~shared/docs-seed-constants"
import type { LinkDebugLogEntry } from "~shared/link-debug-log"
import { linkOperationSchema } from "~shared/link-operations"
import { getFilenameFromUrl } from "~shared/link-title"
import { playerPreferencesSchema } from "~shared/player-preferences"
import type { PlayerPreferences } from "~shared/player-preferences"
import {
  clientMessageSchema,
  remotePlayRequestSchema,
} from "~shared/realtime-messages"
import type {
  ClientMessage,
  Receiver,
  RemotePlaybackIntent,
  ServerMessage,
} from "~shared/realtime-messages"

import { createLinkMetadata } from "~/features/links/link-metadata-normalization"
import {
  CreatePluginDomainPayloadSchema,
  CreatePluginServerPayloadSchema,
  ExtractQuerySchema,
  SetCredentialPayloadSchema,
  SetProxyKeyPayloadSchema,
  TogglePluginServerPayloadSchema,
} from "~/lib/api-contracts"
import { isDevelopmentFreezeUsageEnabled } from "~/lib/development-settings"
import { decideSavePresentation } from "~/lib/extraction/presentation"
import { createRemoteTargetId, parseRemoteTargetId } from "~/lib/remote-target"

import {
  createAccountTables,
  readAccountFromD1,
  readMeta,
  storeAccountCopy,
  writeMeta,
} from "./account-schema"
import { AccountStore } from "./account-store"
import {
  createLinkArtworkRequest,
  findArtwork,
  findSavedEpisodes,
  toSavedArtwork,
} from "./artwork"
import { Extractor, toExtractionError } from "./extraction"
import {
  failure,
  failureResponse,
  linkFailure,
  LINK_MISSING_MESSAGE,
} from "./failure"
import { Library, readSavedArtwork } from "./library"
import type { SaveLinkInput } from "./library"
import { readLibraryUsage } from "./library-storage"
import { EXTRACTION_DEADLINE_MS, getRunId, LinkRunner } from "./link-runner"
import { prepareLinkStorage } from "./link-storage"
import { ManagedUsage } from "./managed-usage"
import { PluginRegistry } from "./plugin-servers"
import { ProxyKeys } from "./proxy"

const RETENTION_DAY_OPTIONS = [7, 15, 30]
const MAX_RETENTION_DAYS = 30
const WARNING_RATIO = 0.8
const CLAIM_BATCH = 10
const MAX_LINKS_PER_DELETE = 50
const REMOTE_COMMAND_TTL_MS = 5 * 60 * 1000
const REMOTE_PAYLOAD_LIMIT_BYTES = 16 * 1024
const MAX_ARTWORK_REQUESTS = 12
const SOCKET_MESSAGE_LIMIT = 4096
const DEVICE_NAME_LIMIT = 80

const REVOKED_SOCKET_CODE = 4001
const ERASED_SOCKET_CODE = 4401

type AttemptResult = Pick<
  LinkDebugLogEntry,
  "outcome" | "errorCode" | "detail" | "httpStatus" | "nodeCount"
>

export type AccountState = "ready" | "account_gone"

const saveLinkSchema = struct({
  operationId: nonempty,
  url: nonempty,
  title: optional(text),
  meta: text,
  extractionState: optional(choices(["queued"])),
  seedFixture: optional(
    struct({ createdAt: numeric, extractionFailure: optional(text) })
  ),
})

const linkIdSchema = struct({ operationId: nonempty, id: nonempty })
const operationSchema = struct({ operationId: nonempty })

interface SocketIdentity {
  readonly sessionId: string
  readonly receiverId: string
  readonly deviceName: string
  readonly connectedAt: number
  readonly controls?: string
}

interface RemoteCommandRow {
  readonly [column: string]: SqlStorageValue
  readonly id: string
  readonly target_session_id: string
  readonly target_receiver_id: string
  readonly payload: string
  readonly status: string
}

const isDevelopment = (env: Env): boolean =>
  import.meta.env.DEV && env.ENVIRONMENT === "development"

const readBody = async <Value>(
  request: Request,
  schema: Decoder<Value>
): Promise<Value> => {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    throw failure("ValidationError", "Send a valid request.")
  }
  const decoded = schema.decode(body)
  if (!decoded.ok) {
    throw failure("ValidationError", "Send a valid request.")
  }
  return decoded.success
}

const readRetentionDays = (value: number): number => {
  if (!RETENTION_DAY_OPTIONS.includes(value)) {
    throw failure("ValidationError", "Choose an available auto-delete period")
  }
  return value
}

const readLinkUrl = (value: string): string => {
  const url = URL.parse(value.trim())
  if (!url || !["http:", "https:"].includes(url.protocol)) {
    throw linkFailure(400, "Enter a valid URL.")
  }
  return url.href
}

export class UserRealtimeRoom extends DurableObject<Env> {
  private readonly store: AccountStore
  private readonly library: Library
  private readonly usage: ManagedUsage
  private readonly registry: PluginRegistry
  private readonly proxyKeys: ProxyKeys
  private readonly extractor: Extractor
  private readonly runner: LinkRunner
  private readonly routes: Hono
  private isUsageFrozen: boolean
  private isHydrated = false
  private readonly artworkRuns = new Set<string>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong")
    )
    this.isUsageFrozen = isDevelopment(env)
    this.routes = this.createRoutes()
    this.store = new AccountStore(ctx.storage, Date.now, (delta) =>
      this.broadcast({ type: "sync.delta", ...delta })
    )
    this.library = new Library(this.store)
    this.usage = new ManagedUsage(this.store)
    this.registry = new PluginRegistry(this.store, env)
    this.proxyKeys = new ProxyKeys(this.store, env)
    this.extractor = new Extractor({
      env,
      registry: this.registry,
      proxyKeys: this.proxyKeys,
      usage: this.usage,
      videoQualities: () => this.playerPreferences().videoQualities ?? [],
    })
    this.runner = new LinkRunner({
      clock: {
        now: Date.now,
        sleep: (delayMs) => scheduler.wait(delayMs),
        random: Math.random,
      },
      env,
      userId: () => this.store.userId,
      library: this.library,
      extractor: this.extractor,
      broadcast: this.broadcast,
      isUsageFrozen: () => this.isUsageFrozen,
      saveArtwork: this.saveLinkArtwork,
    })
  }

  async ensureHydrated(userId: string): Promise<AccountState> {
    if (this.isHydrated) {
      return "ready"
    }
    return await this.ctx.blockConcurrencyWhile(async () => {
      const { sql } = this.ctx.storage
      const isStored =
        sql
          .exec("SELECT 1 FROM sqlite_master WHERE name = 'account_meta'")
          .toArray().length > 0 && readMeta(sql, "user_id") === userId
      if (!isStored) {
        const copy = await readAccountFromD1(this.env.DB, userId)
        if (!copy) {
          return "account_gone"
        }
        storeAccountCopy(this.ctx.storage, copy, { userId, now: Date.now() })
      }
      if (readMeta(sql, "d1_migration_recorded") !== "1") {
        await this.env.DB.prepare(
          "UPDATE users SET do_migrated_at = ?2 WHERE id = ?1 AND do_migrated_at IS NULL"
        )
          .bind(userId, Date.now())
          .run()
        writeMeta(sql, "d1_migration_recorded", "1")
      }
      createAccountTables(sql)
      prepareLinkStorage(this.ctx.storage)
      this.isHydrated = true
      await this.scheduleAlarm()
      return "ready"
    })
  }

  async revokeSession(
    userId: string,
    sessionId: string,
    expiresAt: number
  ): Promise<void> {
    if ((await this.ensureHydrated(userId)) === "account_gone") {
      return
    }
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO revoked_sessions (session_id, expires_at) VALUES (?, ?)",
      sessionId,
      expiresAt
    )
    for (const socket of this.ctx.getWebSockets(sessionId)) {
      socket.close(REVOKED_SOCKET_CODE, "Session revoked")
    }
    this.announcePresence()
    await this.scheduleAlarm()
  }

  async isSessionActive(userId: string, sessionId: string): Promise<boolean> {
    return (
      (await this.ensureHydrated(userId)) === "ready" &&
      this.ctx.storage.sql
        .exec("SELECT 1 FROM revoked_sessions WHERE session_id = ?", sessionId)
        .toArray().length === 0
    )
  }

  async eraseAll(): Promise<void> {
    for (const socket of this.ctx.getWebSockets()) {
      socket.close(ERASED_SOCKET_CODE, "Account deleted")
    }
    this.isHydrated = false
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }

  async saveShared(
    userId: string,
    sessionId: string,
    url: string
  ): Promise<string | null> {
    if (!(await this.isSessionActive(userId, sessionId))) {
      return null
    }
    const { result } = await this.saveLink({
      operationId: crypto.randomUUID(),
      url,
      metaJson: JSON.stringify(
        createLinkMetadata({ meta: { title: getFilenameFromUrl(url) } })
      ),
      queued: true,
    })
    return result.id
  }

  async refreshPluginServer(
    userId: string,
    serverId: string
  ): Promise<"verified" | "down" | "missing"> {
    if (
      (await this.ensureHydrated(userId)) === "account_gone" ||
      !this.registry.servers().some(({ id }) => id === serverId)
    ) {
      return "missing"
    }
    try {
      await this.registry.refresh(serverId)
      return "verified"
    } catch {
      return "down"
    }
  }

  override async fetch(request: Request): Promise<Response> {
    const userId = request.headers.get("X-Lynvo-User-Id")
    const sessionId = request.headers.get("X-Lynvo-Session-Id")
    if (
      !userId ||
      !sessionId ||
      !(await this.isSessionActive(userId, sessionId))
    ) {
      return failureResponse(failure("UnauthorizedError", "Session expired"))
    }
    this.isUsageFrozen =
      isDevelopment(this.env) && isDevelopmentFreezeUsageEnabled(request)
    return await this.routes.fetch(request)
  }

  override async alarm(): Promise<void> {
    const { sql } = this.ctx.storage
    if (!this.isHydrated) {
      const hasTables =
        sql
          .exec("SELECT 1 FROM sqlite_master WHERE name = 'account_meta'")
          .toArray().length > 0
      const userId = hasTables ? readMeta(sql, "user_id") : undefined
      if (!userId || (await this.ensureHydrated(userId)) === "account_gone") {
        return
      }
    }
    try {
      const now = Date.now()
      this.library.deleteExpired()
      this.expireRemoteCommands(now)
      sql.exec("DELETE FROM revoked_sessions WHERE expires_at <= ?", now)
      const proxyRefresh = this.proxyKeys.nextRefresh()
      await Promise.allSettled([
        this.runClaims(this.library.claimDue(CLAIM_BATCH)),
        proxyRefresh !== null && proxyRefresh <= now
          ? this.proxyKeys.refreshBalance()
          : undefined,
      ])
    } finally {
      await this.scheduleAlarm()
    }
  }

  override webSocketMessage(
    socket: WebSocket,
    raw: ArrayBuffer | string
  ): void {
    if (typeof raw !== "string" || raw.length > SOCKET_MESSAGE_LIMIT) {
      socket.close(1003, "Unsupported message")
      return
    }
    let message: ClientMessage
    try {
      message = clientMessageSchema.parse(JSON.parse(raw))
    } catch {
      socket.close(1003, "Unsupported message")
      return
    }
    const identity = this.readIdentity(socket)
    if (!identity) {
      return
    }
    switch (message.type) {
      case "sync.resync":
        this.send(socket, {
          type: "sync.state",
          sync: this.store.syncSince(message.sinceVersion),
        })
        break
      case "remote.control":
        this.controlReceiver(socket, identity, message.targetId)
        break
      case "remote.release":
        this.releaseControllers(identity)
        break
      default:
        this.acknowledgeRemotePlay(identity, message)
    }
  }

  private controlReceiver = (
    socket: WebSocket,
    { controls: _previous, ...identity }: SocketIdentity,
    targetId: string | null
  ): void => {
    const isPresent =
      targetId !== null &&
      this.receivers().some((receiver) => receiver.id === targetId)
    socket.serializeAttachment(
      isPresent ? { ...identity, controls: targetId } : identity
    )
    this.announcePresence()
  }

  private releaseControllers = (receiver: SocketIdentity): void => {
    const receiverId = createRemoteTargetId(
      receiver.sessionId,
      receiver.receiverId
    )
    for (const socket of this.ctx.getWebSockets()) {
      const identity = this.readIdentity(socket)
      if (identity?.controls === receiverId) {
        const { controls: _released, ...rest } = identity
        socket.serializeAttachment(rest)
      }
    }
    this.announcePresence()
  }

  override webSocketClose(): void {
    this.announcePresence()
  }

  override webSocketError(): void {
    this.announcePresence()
  }

  private createRoutes = () => {
    const app = new Hono()
    app.onError((error) => failureResponse(error))
    app.notFound(() =>
      failureResponse(failure("NotFoundError", "Route not found."))
    )
    this.addLinkRoutes(app)
    this.addStorageRoutes(app)
    this.addPluginRoutes(app)
    this.addProxyRoutes(app)
    this.addPlaybackRoutes(app)
    return app
  }

  private addLinkRoutes = (app: Hono): void => {
    app.get("/api/data/links", (context) => {
      this.ctx.waitUntil(
        this.fillMissingArtwork(this.library.idsWithoutArtwork())
      )
      return context.json({ links: this.library.list() }, 200, {
        "X-Lynvo-Data-Version": String(this.store.readVersion()),
        "X-Lynvo-User-Id": this.store.userId,
      })
    })
    app.get("/api/data/links/files", (context) => {
      const ids = (context.req.query("ids") ?? "").split(
        ",",
        LINK_FILES_REQUEST_LIMIT
      )
      this.ctx.waitUntil(this.fillMissingArtwork(ids))
      return context.body(this.library.filesResponse(ids), 200, {
        "Content-Type": "application/json",
      })
    })
    app.get("/api/data/links/:id/debug-log", (context) => {
      const id = context.req.param("id")
      if (this.library.read(id) === undefined) {
        throw linkFailure(404, LINK_MISSING_MESSAGE)
      }
      return context.json({ entries: this.library.debugLog(id) })
    })
    app.post("/api/data/links/create-or-update", async (context) => {
      const input = await readBody(context.req.raw, saveLinkSchema)
      if (input.seedFixture && !isDevelopment(this.env)) {
        throw failure("ForbiddenError", "Seed data is not available here.")
      }
      const outcome = await this.saveLink({
        operationId: input.operationId,
        url: readLinkUrl(input.url),
        title: input.title,
        metaJson: input.meta,
        queued: input.extractionState === "queued",
        fixture: input.seedFixture,
      })
      if (!outcome.replayed && input.extractionState !== "queued") {
        this.ctx.waitUntil(this.fillMissingArtwork([outcome.result.id]))
      }
      return context.json({
        id: outcome.result.id,
        replayed: outcome.replayed,
        dataVersion: outcome.dataVersion,
      })
    })
    app.post("/api/data/links/apply-metadata-operation", async (context) => {
      const input = await readBody(
        context.req.raw,
        struct({
          operationId: nonempty,
          id: nonempty,
          operation: linkOperationSchema,
        })
      )
      const outcome = this.library.applyOperation(
        input.operationId,
        input.id,
        input.operation
      )
      if (
        !outcome.replayed &&
        (input.operation.kind === "setArtwork" ||
          input.operation.kind === "replaceExtraction")
      ) {
        this.ctx.waitUntil(this.saveLinkArtwork(input.id))
      }
      return context.json({
        success: true,
        replayed: outcome.replayed,
        dataVersion: outcome.dataVersion,
      })
    })
    const removeLinks = (operationId: string, ids: ReadonlyArray<string>) => {
      const outcome = this.library.remove(operationId, ids)
      return {
        success: true,
        replayed: outcome.replayed,
        deletedLinks: outcome.result.deletedLinks,
        dataVersion: outcome.dataVersion,
      }
    }
    app.post("/api/data/links/delete", async (context) => {
      const input = await readBody(context.req.raw, linkIdSchema)
      return context.json(removeLinks(input.operationId, [input.id]))
    })
    app.post("/api/data/links/delete-many", async (context) => {
      const input = await readBody(
        context.req.raw,
        DeleteSavedLinksByIdsPayloadSchema
      )
      return context.json(
        removeLinks(input.operationId, input.ids.slice(0, MAX_LINKS_PER_DELETE))
      )
    })
    app.post("/api/data/links/clear", async (context) => {
      const { operationId } = await readBody(context.req.raw, operationSchema)
      const outcome = this.library.clear(operationId)
      return context.json({
        success: true,
        replayed: outcome.replayed,
        deletedLinks: outcome.result.deletedLinks,
        dataVersion: outcome.dataVersion,
      })
    })
    app.post("/api/data/media-artwork", async (context) => {
      const { requests } = await readBody(
        context.req.raw,
        struct({
          requests: list(MediaArtworkRequestSchema).refine(
            (items) => items.length > 0 && items.length <= MAX_ARTWORK_REQUESTS,
            "Send between 1 and 12 artwork requests"
          ),
        })
      )
      return context.json({ results: await findArtwork(this.env, requests) })
    })
  }

  private addStorageRoutes = (app: Hono): void => {
    app.get("/api/data/storage-settings", (context) => {
      const usage = readLibraryUsage(this.store.sql)
      return context.json({
        enforcedBytes: usage.bytes,
        linkBytes: usage.bytes,
        savedLinkCount: usage.links,
        averageLinkBytes:
          usage.links === 0 ? 0 : Math.round(usage.bytes / usage.links),
        storageLimitBytes: LIBRARY_LIMIT_BYTES,
        storageWarningBytes: LIBRARY_LIMIT_BYTES * WARNING_RATIO,
        retentionDays: this.library.retentionDays(),
        retentionDayOptions: RETENTION_DAY_OPTIONS,
        defaultRetentionDays: MAX_RETENTION_DAYS,
        maxRetentionDays: MAX_RETENTION_DAYS,
      })
    })
    app.get("/api/data/storage-settings/retention-preview", (context) =>
      context.json({
        expiredLinkCount: this.library.countExpiredAt(
          readRetentionDays(Number(context.req.query("days")))
        ),
      })
    )
    app.patch("/api/data/storage-settings", async (context) => {
      const input = await readBody(
        context.req.raw,
        struct({ days: numeric, deleteExpiredLinks: optional(flag) })
      )
      const outcome = this.library.setRetention(
        readRetentionDays(input.days),
        input.deleteExpiredLinks === true
      )
      await this.scheduleAlarm()
      return context.json({
        success: true,
        deletedLinks: outcome.result.deletedLinks,
        dataVersion: outcome.dataVersion,
      })
    })
    app.get("/api/data/usage", (context) => context.json(this.usage.snapshot()))
    app.post("/api/data/usage/docs-seed", async (context) => {
      const input = await readBody(
        context.req.raw,
        struct({ operationId: nonempty, used: optional(numeric) })
      )
      if (
        !isDevelopment(this.env) ||
        !input.operationId.startsWith(
          DOCS_SEED_MANAGED_USAGE_OPERATION_ID_PREFIX
        )
      ) {
        throw failure("ForbiddenError", "Seed data is not available here.")
      }
      this.usage.setForSeed(input.used ?? 0)
      return context.json({ success: true })
    })
    app.get("/api/settings/player", (context) =>
      context.json(this.playerPreferences())
    )
    app.patch("/api/settings/player", async (context) => {
      const preferences = await readBody(
        context.req.raw,
        playerPreferencesSchema
      )
      const { dataVersion } = this.store.mutate(() => {
        const { sql } = this.store
        if (preferences.rangeSupportedPlayerId) {
          writeMeta(
            sql,
            "range_supported_player_id",
            preferences.rangeSupportedPlayerId
          )
        }
        if (preferences.rangeUnsupportedPlayerId) {
          writeMeta(
            sql,
            "range_unsupported_player_id",
            preferences.rangeUnsupportedPlayerId
          )
        }
        if (preferences.autoPickServer !== undefined) {
          writeMeta(
            sql,
            "auto_pick_server",
            preferences.autoPickServer ? "on" : "off"
          )
        }
        if (preferences.videoQualities) {
          writeMeta(
            sql,
            "video_qualities",
            preferences.videoQualities.join(",")
          )
        }
        return {
          op: { kind: "settings", scope: "player" },
          result: undefined,
        }
      })
      return context.json({ success: true, dataVersion })
    })
  }

  private addPluginRoutes = (app: Hono): void => {
    app.get("/api/plugin-servers", (context) =>
      context.json(this.registry.list())
    )
    app.post("/api/plugin-servers", async (context) => {
      const input = await readBody(
        context.req.raw,
        CreatePluginServerPayloadSchema
      )
      const { result, dataVersion } = await this.registry.register(
        input.baseUrl,
        input.apiKey
      )
      return context.json({ success: true, id: result.id, dataVersion })
    })
    app.get("/api/plugin-servers/usage", async (context) =>
      context.json(await this.registry.usage())
    )
    app.delete("/api/plugin-servers/:id", async (context) => {
      const { dataVersion } = await this.registry.remove(
        context.req.param("id")
      )
      return context.json({ success: true, dataVersion })
    })
    app.post("/api/plugin-servers/:id/refresh", async (context) => {
      const { dataVersion } = await this.registry.refresh(
        context.req.param("id")
      )
      return context.json({ success: true, dataVersion })
    })
    app.post("/api/plugin-servers/:id/toggle", async (context) => {
      const { enabled } = await readBody(
        context.req.raw,
        TogglePluginServerPayloadSchema
      )
      const { dataVersion } = this.registry.setFlag(
        context.req.param("id"),
        "enabled",
        enabled
      )
      return context.json({ success: true, dataVersion })
    })
    app.post("/api/plugin-servers/:id/proxy/toggle", async (context) => {
      const { enabled } = await readBody(
        context.req.raw,
        TogglePluginServerPayloadSchema
      )
      const { dataVersion } = this.registry.setFlag(
        context.req.param("id"),
        "proxy_enabled",
        enabled
      )
      return context.json({ success: true, dataVersion })
    })
    app.get("/api/plugin-domains", (context) =>
      context.json(this.registry.domains())
    )
    app.post("/api/plugin-domains", async (context) => {
      const { dataVersion } = await this.registry.saveDomain(
        await readBody(context.req.raw, CreatePluginDomainPayloadSchema)
      )
      return context.json({ success: true, dataVersion })
    })
    app.delete("/api/plugin-domains/:id", (context) => {
      const { dataVersion } = this.registry.removeDomain(
        context.req.param("id")
      )
      return context.json({ success: true, dataVersion })
    })
    app.patch("/api/plugin-domains/:id/credential", async (context) => {
      const { dataVersion } = await this.registry.setDomainCredential(
        context.req.param("id"),
        await readBody(context.req.raw, SetCredentialPayloadSchema)
      )
      return context.json({ success: true, dataVersion })
    })
  }

  private addProxyRoutes = (app: Hono): void => {
    app.get("/api/proxy", (context) => context.json(this.proxyKeys.state()))
    app.post("/api/proxy/key", async (context) => {
      const { token } = await readBody(
        context.req.raw,
        SetProxyKeyPayloadSchema
      )
      const { result, dataVersion } = await this.proxyKeys.save(token)
      await this.scheduleAlarm()
      return context.json({ success: true, ...result, dataVersion })
    })
    app.post("/api/proxy/balance/refresh", async (context) => {
      const { result, dataVersion } = await this.proxyKeys.refreshBalance()
      return context.json({ success: true, ...result, dataVersion })
    })
  }

  private addPlaybackRoutes = (app: Hono): void => {
    app.get("/api/realtime", (context) => this.openSocket(context.req.raw))
    app.post("/api/remote/play", async (context) => {
      const input = await readBody(context.req.raw, remotePlayRequestSchema)
      const status = this.sendRemotePlay(input)
      await this.scheduleAlarm()
      return context.json({ success: true, commandId: input.commandId, status })
    })
    app.post("/api/extract", async (context) => {
      const input = await readBody(context.req.raw, ExtractQuerySchema)
      const requestId =
        context.req.header("X-Request-Id") ?? crypto.randomUUID()
      const startedAt = Date.now()
      const record = (attempt: AttemptResult): void => {
        if (input.linkId && !context.req.raw.signal.aborted) {
          const at = Date.now()
          this.library.recordAttempt(input.linkId, {
            ...attempt,
            at,
            requestId,
            durationMs: at - startedAt,
            url: input.kind === "node" ? input.url : undefined,
          })
        }
      }
      try {
        const extracted = await this.extractor.extract({
          url: input.url,
          kind: input.kind ?? "source",
          isFolder: input.isFolder,
          operationId: requestId,
          pluginServerId: input.pluginServerId,
          pluginId: input.pluginId,
          freezeUsage: this.isUsageFrozen,
          signal: AbortSignal.any([
            context.req.raw.signal,
            AbortSignal.timeout(EXTRACTION_DEADLINE_MS),
          ]),
        })
        if (decideSavePresentation(extracted.links).kind === "error") {
          record({ outcome: "failed", errorCode: "EMPTY_RESULT" })
        } else if (input.kind !== "node") {
          record({ outcome: "complete", nodeCount: extracted.links.length })
        }
        return context.json(extracted)
      } catch (error) {
        const known = toExtractionError(error)
        record({
          outcome: "failed",
          errorCode: known.message.split(".")[0],
          detail: known.detail,
          httpStatus: known.status,
        })
        return context.json(
          {
            _tag: "ExtractionError",
            message: known.message,
            detail: known.detail,
            status: known.status,
            retryAfterSeconds: known.retryAfterSeconds,
            credentialSource: known.credentialSource,
          },
          422
        )
      }
    })
  }

  private saveLink = async (input: SaveLinkInput) => {
    const receivedAt = Date.now()
    const outcome = this.library.save(input)
    if (outcome.claimedId) {
      const claim = this.library.claimFor(outcome.claimedId)
      if (claim) {
        this.ctx.waitUntil(this.runClaims([claim], receivedAt))
      }
    }
    await this.scheduleAlarm()
    return outcome
  }

  private runClaims = async (
    claims: Parameters<LinkRunner["runAll"]>[0],
    saveReceivedMs = Date.now()
  ): Promise<void> => {
    if (claims.length === 0) {
      return
    }
    try {
      await Promise.allSettled(
        claims.map((claim) =>
          withWideEvent(
            {
              event: "rpc.call",
              requestId: getRunId(claim),
              service: "lynvo",
              route: "extract-link",
            },
            { sampleRate: Number(this.env.LOG_SAMPLE_RATE) },
            async () => {
              enrichEvent({ saveReceivedMs, attempt: claim.attempt })
              await this.runner.run(claim)
            }
          )
        )
      )
    } finally {
      await this.scheduleAlarm()
    }
  }

  private readLinkItem = (linkId: string) => {
    const row = this.library.read(linkId)
    return (
      row && {
        url: row.url,
        title: row.title ?? getFilenameFromUrl(row.url),
        timestamp: row.created_at,
        metadata: this.library.metadata(row),
        artwork: readSavedArtwork(row),
      }
    )
  }

  private saveLinkArtwork = async (linkId: string): Promise<void> => {
    const item = this.readLinkItem(linkId)
    const request = item && createLinkArtworkRequest(item)
    if (!request) {
      return
    }
    const [result] = await findArtwork(this.env, [
      { ...request, includeTvMaze: true },
    ])
    const artwork = result && toSavedArtwork(request, result)
    if (!artwork) {
      return
    }
    const isSameShow = item.artwork?.providerId === artwork.providerId
    this.library.setResolvedArtwork(linkId, {
      ...artwork,
      episodes: isSameShow ? item.artwork?.episodes : undefined,
    })
    await this.saveEpisodeArtwork(linkId)
  }

  private saveEpisodeArtwork = async (linkId: string): Promise<void> => {
    const item = this.readLinkItem(linkId)
    const episodes = item && (await findSavedEpisodes(this.env, item))
    const current = this.readLinkItem(linkId)?.artwork
    if (
      episodes &&
      current &&
      current.providerId === item.artwork?.providerId
    ) {
      this.library.setResolvedArtwork(linkId, { ...current, episodes })
    }
  }

  private fillMissingArtwork = async (
    linkIds: ReadonlyArray<string>
  ): Promise<void> => {
    const waiting = linkIds.filter((id) => !this.artworkRuns.has(id))
    for (const id of waiting) {
      this.artworkRuns.add(id)
    }
    await Promise.allSettled(
      waiting.map(async (id) => {
        const artwork = this.readLinkItem(id)?.artwork
        await (artwork ? this.saveEpisodeArtwork(id) : this.saveLinkArtwork(id))
      })
    )
    for (const id of waiting) {
      this.artworkRuns.delete(id)
    }
  }

  private playerPreferences = (): PlayerPreferences => {
    const autoPickServer = readMeta(this.store.sql, "auto_pick_server")
    const videoQualities = readMeta(this.store.sql, "video_qualities")
    const decoded = playerPreferencesSchema.decode({
      rangeSupportedPlayerId: readMeta(
        this.store.sql,
        "range_supported_player_id"
      ),
      rangeUnsupportedPlayerId: readMeta(
        this.store.sql,
        "range_unsupported_player_id"
      ),
      ...(autoPickServer && { autoPickServer: autoPickServer === "on" }),
      videoQualities: videoQualities?.split(",").filter(Boolean),
    })
    return decoded.ok ? decoded.success : {}
  }

  private openSocket = (request: Request): Response => {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      throw failure("ValidationError", "Open this address as a WebSocket.")
    }
    const params = new URL(request.url).searchParams
    const receiverId = params.get("receiverId") ?? ""
    if (!/^[\w-]{1,64}$/.test(receiverId)) {
      throw failure("ValidationError", "Send a valid request.")
    }
    const sinceVersion = Number(params.get("sinceVersion") ?? Number.NaN)
    const identity: SocketIdentity = {
      sessionId: request.headers.get("X-Lynvo-Session-Id") ?? "",
      receiverId,
      deviceName: (params.get("deviceName")?.trim() || "Unknown device").slice(
        0,
        DEVICE_NAME_LIMIT
      ),
      connectedAt: Date.now(),
    }
    for (const socket of this.ctx.getWebSockets(receiverId)) {
      if (this.readIdentity(socket)?.sessionId === identity.sessionId) {
        socket.close(1000, "Receiver replaced")
      }
    }
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server, [identity.sessionId, receiverId])
    server.serializeAttachment(identity)
    this.send(server, {
      type: "session_hello",
      userId: this.store.userId,
      sessionId: identity.sessionId,
      buildTime: __BUILD_TIME__,
      playerPreferences: this.playerPreferences(),
      receivers: this.receivers(),
      sync: this.store.syncSince(
        Number.isSafeInteger(sinceVersion) ? sinceVersion : undefined
      ),
      pendingRemoteCommands: this.pendingCommands(identity),
    })
    this.announcePresence(server)
    return new Response(null, { status: 101, webSocket: client })
  }

  private readIdentity = (socket: WebSocket): SocketIdentity | null =>
    socket.deserializeAttachment() as SocketIdentity | null

  private receivers = (): Array<Receiver> => {
    const receivers = new Map<string, Receiver>()
    for (const socket of this.ctx.getWebSockets()) {
      const identity = this.readIdentity(socket)
      if (identity && socket.readyState === WebSocket.OPEN) {
        const id = createRemoteTargetId(identity.sessionId, identity.receiverId)
        receivers.set(id, {
          id,
          receiverId: identity.receiverId,
          sessionId: identity.sessionId,
          deviceName: identity.deviceName,
          lastActiveAt: identity.connectedAt,
          controls: identity.controls,
        })
      }
    }
    return [...receivers.values()]
  }

  private announcePresence = (except?: WebSocket): void => {
    const message: ServerMessage = {
      type: "presence.changed",
      receivers: this.receivers(),
    }
    for (const socket of this.ctx.getWebSockets()) {
      if (socket !== except) {
        this.send(socket, message)
      }
    }
  }

  private broadcast = (message: ServerMessage): void => {
    for (const socket of this.ctx.getWebSockets()) {
      this.send(socket, message)
    }
  }

  private send = (socket: WebSocket, message: ServerMessage): boolean => {
    if (socket.readyState !== WebSocket.OPEN) {
      return false
    }
    try {
      socket.send(JSON.stringify(message))
      return true
    } catch {
      socket.close(1011, "Unreachable")
      return false
    }
  }

  private sendRemotePlay = (input: {
    readonly commandId: string
    readonly targetId: string
    readonly intent: RemotePlaybackIntent
  }): string => {
    const target = parseRemoteTargetId(input.targetId)
    if (!target) {
      throw failure("ValidationError", "Remote receiver target is invalid")
    }
    const payload = JSON.stringify(input.intent)
    if (
      new TextEncoder().encode(payload).byteLength > REMOTE_PAYLOAD_LIMIT_BYTES
    ) {
      throw failure("ValidationError", "Send a valid request.")
    }
    const { sql } = this.store
    const [previous] = sql
      .exec<RemoteCommandRow>(
        "SELECT * FROM remote_commands WHERE id = ?",
        input.commandId
      )
      .toArray()
    if (previous) {
      return previous.status
    }
    const sockets = this.ctx
      .getWebSockets(target.receiverId)
      .filter(
        (socket) => this.readIdentity(socket)?.sessionId === target.sessionId
      )
    if (sockets.length === 0) {
      throw failure("ValidationError", "Remote receiver is offline")
    }
    const now = Date.now()
    sql.exec(
      `INSERT INTO remote_commands (id, target_session_id, target_receiver_id, payload, status, created_at, expires_at)
       VALUES (?, ?, ?, ?, 'queued', ?, ?)`,
      input.commandId,
      target.sessionId,
      target.receiverId,
      payload,
      now,
      now + REMOTE_COMMAND_TTL_MS
    )
    for (const socket of sockets) {
      this.send(socket, {
        type: "remote.play",
        commandId: input.commandId,
        intent: input.intent,
      })
    }
    return "queued"
  }

  private pendingCommands = (identity: SocketIdentity) =>
    this.store.sql
      .exec<RemoteCommandRow>(
        `SELECT * FROM remote_commands
         WHERE target_session_id = ? AND target_receiver_id = ? AND status = 'queued' AND expires_at > ?
         ORDER BY created_at`,
        identity.sessionId,
        identity.receiverId,
        Date.now()
      )
      .toArray()
      .map((row) => ({
        commandId: row.id,
        intent: JSON.parse(row.payload) as RemotePlaybackIntent,
      }))

  private acknowledgeRemotePlay = (
    identity: SocketIdentity,
    message: Extract<ClientMessage, { type: "remote.ack" }>
  ): void => {
    const status = message.ok ? "applied" : "failed"
    const { rowsWritten } = this.store.sql.exec(
      `UPDATE remote_commands SET status = ?, result_message = ?
       WHERE id = ? AND target_session_id = ? AND target_receiver_id = ? AND status = 'queued'`,
      status,
      message.error ?? null,
      message.commandId,
      identity.sessionId,
      identity.receiverId
    )
    if (rowsWritten > 0) {
      this.broadcast({
        type: "remote.status",
        commandId: message.commandId,
        status,
        error: message.error,
      })
    }
  }

  private expireRemoteCommands = (now: number): void => {
    const expired = this.store.sql
      .exec<RemoteCommandRow>(
        "SELECT * FROM remote_commands WHERE expires_at <= ?",
        now
      )
      .toArray()
    for (const command of expired) {
      if (command.status === "queued") {
        this.broadcast({
          type: "remote.status",
          commandId: command.id,
          status: "failed",
          error: "The device did not respond",
        })
      }
    }
    this.store.sql.exec(
      "DELETE FROM remote_commands WHERE expires_at <= ?",
      now
    )
  }

  private scheduleAlarm = async (): Promise<void> => {
    if (!this.isHydrated) {
      return
    }
    const other = this.ctx.storage.sql
      .exec<{ due: number | null }>(
        `SELECT min(due) AS due FROM (
           SELECT min(expires_at) AS due FROM remote_commands
           UNION ALL SELECT min(expires_at) FROM revoked_sessions
         )`
      )
      .one().due
    const deadlines = [
      this.library.nextDeadline(),
      this.proxyKeys.nextRefresh(),
      other,
    ].filter((deadline) => deadline !== null)
    if (deadlines.length === 0) {
      await this.ctx.storage.deleteAlarm()
      return
    }
    await this.ctx.storage.setAlarm(
      Math.max(Date.now(), Math.min(...deadlines))
    )
  }
}
